// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {Pausable} from "@openzeppelin/contracts/utils/Pausable.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/// @title TradeEscrow
/// @notice Non-custodial export escrow for a single ERC-20 stablecoin.
/// @dev Funds can only leave through the deal state machine below. The owner can pause *new*
/// deals, set the fee (capped by MAX_FEE_BPS) and set the treasury, but has no function that
/// moves, freezes or re-approves an existing deal's money.
contract TradeEscrow is Ownable, Pausable, ReentrancyGuard {
    using SafeERC20 for IERC20;

    // ---------------------------------------------------------------------
    // Types
    // ---------------------------------------------------------------------

    enum Status {
        Unfunded, // 0: opened, waiting for the importer to fund
        Funded, // 1: money is in escrow, waiting for shipment
        Shipped, // 2: exporter shipped, waiting for approval / dispute / timeout
        Disputed, // 3: a party raised a dispute, waiting for the arbiter
        Settled, // 4: terminal, money has been paid out
        Cancelled // 5: terminal, never funded
    }

    struct Deal {
        address exporter;
        address importer;
        address arbiter;
        address treasury; // snapshotted at openDeal
        uint96 amount; // gross amount funded into escrow
        uint16 feeBps; // snapshotted at openDeal, capped by MAX_FEE_BPS
        uint64 exportDeadline;
        uint64 disputeWindow;
        uint64 shippedAt;
        uint64 disputedAt;
        uint16 resolutionBps; // exporter share of a dispute, in basis points
        bool importerSigned;
        bool exporterSigned;
        Status status;
        bytes32 evidenceHash;
    }

    // ---------------------------------------------------------------------
    // Constants and storage
    // ---------------------------------------------------------------------

    uint16 public constant MAX_FEE_BPS = 500; // 5% hard ceiling
    uint64 public constant MAX_DEADLINE_SECONDS = 365 days;
    uint64 public constant MAX_DISPUTE_WINDOW = 90 days;

    IERC20 public immutable token;
    address public treasury;
    uint16 public feeBps;

    mapping(bytes32 => Deal) private _deals;

    // ---------------------------------------------------------------------
    // Events
    // ---------------------------------------------------------------------

    event DealOpened(
        bytes32 indexed dealId,
        address indexed exporter,
        address indexed importer,
        address arbiter,
        uint96 amount,
        uint64 exportDeadline,
        uint64 disputeWindow,
        uint16 feeBps
    );
    event DealFunded(bytes32 indexed dealId, address indexed importer, uint96 amount);
    event DealShipped(bytes32 indexed dealId, address indexed exporter, bytes32 evidenceHash, uint64 shippedAt);
    event DealApproved(bytes32 indexed dealId, address indexed signer, bool byArbiter);
    event DealDisputed(bytes32 indexed dealId, address indexed raisedBy, uint64 disputedAt);
    event ResolutionSigned(bytes32 indexed dealId, address indexed arbiter, uint16 resolutionBps);
    event DealSettled(
        bytes32 indexed dealId,
        Status indexed finalStatus,
        address indexed settledBy,
        uint96 exporterAmount,
        uint96 importerAmount,
        uint96 feeAmount
    );
    event DealCancelled(bytes32 indexed dealId, address indexed cancelledBy);
    event FeeUpdated(uint16 previousFeeBps, uint16 newFeeBps);
    event TreasuryUpdated(address previousTreasury, address newTreasury);

    // ---------------------------------------------------------------------
    // Errors
    // ---------------------------------------------------------------------

    error ZeroAddress();
    error PartiesNotDistinct();
    error AmountZero();
    error DeadlineInPast();
    error DeadlineTooFar();
    error DisputeWindowTooLong();
    error DealExists();
    error DealNotFound();
    error WrongStatus(Status expected, Status actual);
    error NotExporter();
    error NotImporter();
    error NotArbiter();
    error NotParticipant();
    error Expired();
    error NotExpired();
    error WindowClosed();
    error TimeoutNotReached();
    error ResolutionTooHigh();
    error FeeTooHigh();
    error TransferAmountMismatch(uint256 expected, uint256 received);
    error NothingToSettle();

    // ---------------------------------------------------------------------
    // Construction and admin
    // ---------------------------------------------------------------------

    constructor(address token_, address treasury_, uint16 feeBps_) Ownable(msg.sender) {
        if (token_ == address(0) || treasury_ == address(0)) revert ZeroAddress();
        if (feeBps_ > MAX_FEE_BPS) revert FeeTooHigh();
        token = IERC20(token_);
        treasury = treasury_;
        feeBps = feeBps_;
    }

    /// @notice Pauses only the creation of new deals. Existing deals stay fully settleable.
    function pause() external onlyOwner {
        _pause();
    }

    function unpause() external onlyOwner {
        _unpause();
    }

    /// @notice Updates the fee applied to *new* deals. Live deals keep their snapshot.
    function setFeeBps(uint16 newFeeBps) external onlyOwner {
        if (newFeeBps > MAX_FEE_BPS) revert FeeTooHigh();
        emit FeeUpdated(feeBps, newFeeBps);
        feeBps = newFeeBps;
    }

    /// @notice Updates where the fee is sent. Live deals keep their snapshotted treasury.
    function setTreasury(address newTreasury) external onlyOwner {
        if (newTreasury == address(0)) revert ZeroAddress();
        emit TreasuryUpdated(treasury, newTreasury);
        treasury = newTreasury;
    }

    // ---------------------------------------------------------------------
    // Deal lifecycle
    // ---------------------------------------------------------------------

    /// @notice Opens a deal. The caller becomes the exporter.
    /// @param salt Lets identical terms be opened again instead of being burned by a cancelled deal.
    function openDeal(
        address importer,
        uint96 amount,
        uint64 exportDeadline,
        uint64 disputeWindow,
        address arbiter,
        bytes32 salt
    ) external whenNotPaused returns (bytes32 dealId) {
        if (importer == address(0) || arbiter == address(0)) revert ZeroAddress();
        if (importer == msg.sender || arbiter == msg.sender || arbiter == importer) revert PartiesNotDistinct();
        if (amount == 0) revert AmountZero();
        if (exportDeadline <= block.timestamp) revert DeadlineInPast();
        if (exportDeadline > block.timestamp + MAX_DEADLINE_SECONDS) revert DeadlineTooFar();
        if (disputeWindow > MAX_DISPUTE_WINDOW) revert DisputeWindowTooLong();

        dealId = keccak256(
            abi.encode(
                block.chainid,
                address(this),
                msg.sender,
                importer,
                amount,
                exportDeadline,
                disputeWindow,
                arbiter,
                salt
            )
        );
        if (_deals[dealId].exporter != address(0)) revert DealExists();

        _deals[dealId] = Deal({
            exporter: msg.sender,
            importer: importer,
            arbiter: arbiter,
            treasury: treasury,
            amount: amount,
            feeBps: feeBps,
            exportDeadline: exportDeadline,
            disputeWindow: disputeWindow,
            shippedAt: 0,
            disputedAt: 0,
            resolutionBps: 0,
            importerSigned: false,
            exporterSigned: false,
            status: Status.Unfunded,
            evidenceHash: bytes32(0)
        });

        emit DealOpened(
            dealId,
            msg.sender,
            importer,
            arbiter,
            amount,
            exportDeadline,
            disputeWindow,
            feeBps
        );
    }

    /// @notice Importer locks the deal amount in escrow.
    function fund(bytes32 dealId) external nonReentrant {
        Deal storage d = _requireDeal(dealId);
        if (msg.sender != d.importer) revert NotImporter();
        if (d.status != Status.Unfunded) revert WrongStatus(Status.Unfunded, d.status);
        if (block.timestamp >= d.exportDeadline) revert Expired();

        uint256 before = token.balanceOf(address(this));
        token.safeTransferFrom(msg.sender, address(this), d.amount);
        uint256 received = token.balanceOf(address(this)) - before;
        // Fee-on-transfer / rebasing tokens would make the escrow insolvent for the last deal.
        if (received != d.amount) revert TransferAmountMismatch(d.amount, received);

        d.status = Status.Funded;
        emit DealFunded(dealId, msg.sender, d.amount);
    }

    /// @notice Exporter records shipment and its evidence hash.
    function markShipped(bytes32 dealId, bytes32 evidenceHash) external {
        Deal storage d = _requireDeal(dealId);
        if (msg.sender != d.exporter) revert NotExporter();
        if (d.status != Status.Funded) revert WrongStatus(Status.Funded, d.status);
        if (block.timestamp > d.exportDeadline) revert Expired();

        d.shippedAt = uint64(block.timestamp);
        d.evidenceHash = evidenceHash;
        d.status = Status.Shipped;
        emit DealShipped(dealId, msg.sender, evidenceHash, d.shippedAt);
    }

    /// @notice Importer or arbiter approves the shipment. The exporter is paid immediately.
    function approve(bytes32 dealId) external nonReentrant {
        Deal storage d = _requireDeal(dealId);
        bool byArbiter = msg.sender == d.arbiter;
        if (msg.sender != d.importer && !byArbiter) revert NotParticipant();
        if (d.status != Status.Shipped) revert WrongStatus(Status.Shipped, d.status);
        if (block.timestamp > d.exportDeadline + d.disputeWindow) revert WindowClosed();

        if (byArbiter) {
            d.exporterSigned = true;
        } else {
            d.importerSigned = true;
            d.exporterSigned = true;
        }
        emit DealApproved(dealId, msg.sender, byArbiter);
        _settle(dealId, d, 0, true, msg.sender);
    }

    /// @notice Exporter collects after the importer stayed silent through the dispute window.
    function claimAfterDeadline(bytes32 dealId) external nonReentrant {
        Deal storage d = _requireDeal(dealId);
        if (msg.sender != d.exporter) revert NotExporter();
        if (d.status != Status.Shipped) revert WrongStatus(Status.Shipped, d.status);
        if (block.timestamp <= d.exportDeadline + d.disputeWindow) revert Expired();
        _settle(dealId, d, 0, true, msg.sender);
    }

    /// @notice Importer gets a full refund when nothing shipped before the export deadline.
    function reclaimIfNotShipped(bytes32 dealId) external nonReentrant {
        Deal storage d = _requireDeal(dealId);
        if (msg.sender != d.importer) revert NotImporter();
        if (d.status != Status.Funded) revert WrongStatus(Status.Funded, d.status);
        if (block.timestamp <= d.exportDeadline) revert NotExpired();
        // A refund is never charged the platform fee.
        _settle(dealId, d, 0, false, msg.sender);
    }

    /// @notice Either party can cancel a deal that was never funded. Terms are reusable via a new salt.
    function cancelUnfunded(bytes32 dealId) external {
        Deal storage d = _requireDeal(dealId);
        if (msg.sender != d.exporter && msg.sender != d.importer) revert NotParticipant();
        if (d.status != Status.Unfunded) revert WrongStatus(Status.Unfunded, d.status);
        d.status = Status.Cancelled;
        emit DealCancelled(dealId, msg.sender);
    }

    /// @notice Raises a dispute while the dispute window is open.
    function dispute(bytes32 dealId) external {
        Deal storage d = _requireDeal(dealId);
        if (msg.sender != d.exporter && msg.sender != d.importer && msg.sender != d.arbiter) {
            revert NotParticipant();
        }
        if (d.status != Status.Shipped) revert WrongStatus(Status.Shipped, d.status);
        if (block.timestamp > d.exportDeadline + d.disputeWindow) revert WindowClosed();

        d.disputedAt = uint64(block.timestamp);
        d.status = Status.Disputed;
        emit DealDisputed(dealId, msg.sender, d.disputedAt);
    }

    /// @notice Arbiter's binding split, settled immediately. 0 bps = exporter gets everything,
    /// 10_000 bps = importer gets everything. The fee only ever comes out of the exporter's share.
    function resolve(bytes32 dealId, uint16 resolutionBps_) external nonReentrant {
        Deal storage d = _requireDeal(dealId);
        if (msg.sender != d.arbiter) revert NotArbiter();
        if (d.status != Status.Disputed) revert WrongStatus(Status.Disputed, d.status);
        if (resolutionBps_ > 10_000) revert ResolutionTooHigh();

        d.resolutionBps = resolutionBps_;
        emit ResolutionSigned(dealId, msg.sender, resolutionBps_);
        _settle(dealId, d, resolutionBps_, true, msg.sender);
    }

    /// @notice Permissionless backstop. Pays the exporter when a shipped deal is abandoned, or
    /// when a dispute was raised but the arbiter never resolved it.
    function resolveTimeout(bytes32 dealId) external nonReentrant {
        Deal storage d = _requireDeal(dealId);
        if (d.status == Status.Shipped) {
            if (block.timestamp <= d.exportDeadline + d.disputeWindow) revert TimeoutNotReached();
            _settle(dealId, d, 0, true, msg.sender);
        } else if (d.status == Status.Disputed) {
            if (block.timestamp <= d.exportDeadline + 2 * d.disputeWindow) revert TimeoutNotReached();
            _settle(dealId, d, 0, true, msg.sender);
        } else {
            revert WrongStatus(Status.Shipped, d.status);
        }
    }

    // ---------------------------------------------------------------------
    // Views
    // ---------------------------------------------------------------------

    function getDeal(bytes32 dealId) external view returns (Deal memory) {
        return _deals[dealId];
    }

    function dealExists(bytes32 dealId) external view returns (bool) {
        return _deals[dealId].exporter != address(0);
    }

    function computeDealId(
        address exporter,
        address importer,
        uint96 amount,
        uint64 exportDeadline,
        uint64 disputeWindow,
        address arbiter,
        bytes32 salt
    ) external view returns (bytes32) {
        return
            keccak256(
                abi.encode(
                    block.chainid,
                    address(this),
                    exporter,
                    importer,
                    amount,
                    exportDeadline,
                    disputeWindow,
                    arbiter,
                    salt
                )
            );
    }

    /// @notice Splits `amount` by `resolutionBps` (the importer's share) and the snapshotted fee.
    /// @dev The importer's share is the exact remainder, so the three outputs always sum to `amount`.
    /// @param chargeFee false for a refund, where the importer gets everything and no fee is taken.
    function previewSettlement(uint96 amount, uint16 resolutionBps_, uint16 feeBps_, bool chargeFee)
        public
        pure
        returns (uint96 exporterAmount, uint96 importerAmount, uint96 feeAmount)
    {
        if (resolutionBps_ > 10_000) revert ResolutionTooHigh();
        if (!chargeFee) return (0, amount, 0);
        uint256 grossExporter = (uint256(amount) * (10_000 - resolutionBps_)) / 10_000;
        // The importer gets exactly the remainder, so the two shares always sum to `amount`.
        uint256 grossImporter = uint256(amount) - grossExporter;
        uint256 fee = (grossExporter * feeBps_) / 10_000;
        exporterAmount = uint96(grossExporter - fee);
        importerAmount = uint96(grossImporter);
        feeAmount = uint96(fee);
    }

    // ---------------------------------------------------------------------
    // Internals
    // ---------------------------------------------------------------------

    function _requireDeal(bytes32 dealId) private view returns (Deal storage d) {
        d = _deals[dealId];
        if (d.exporter == address(0)) revert DealNotFound();
    }

    function _settle(
        bytes32 dealId,
        Deal storage d,
        uint16 resolutionBps_,
        bool chargeFee,
        address settledBy
    ) private {
        if (d.status == Status.Settled || d.status == Status.Cancelled) revert NothingToSettle();

        (uint96 toExporter, uint96 toImporter, uint96 fee) = previewSettlement(
            d.amount,
            resolutionBps_,
            d.feeBps,
            chargeFee
        );

        d.amount = 0;
        d.status = Status.Settled;

        if (toExporter > 0) token.safeTransfer(d.exporter, toExporter);
        if (toImporter > 0) token.safeTransfer(d.importer, toImporter);
        if (fee > 0) {
            address feeRecipient = d.treasury;
            if (feeRecipient != address(0)) token.safeTransfer(feeRecipient, fee);
        }

        emit DealSettled(dealId, Status.Settled, settledBy, toExporter, toImporter, fee);
    }
}
