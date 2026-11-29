// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

contract TradeEscrow is Ownable, ReentrancyGuard {
    using SafeERC20 for IERC20;

    struct Deal {
        address exporter;
        address importer;
        address arbiter;
        uint96 amount;
        uint64 exportDeadline;
        uint64 disputeWindow;
        uint64 shippedAt;
        uint64 disputedAt;
        uint16 resolutionBps;
        uint8 votes;
        bool importerSigned;
        bool exporterSigned;
        uint8 status;
    }

    mapping(bytes32 => Deal) public deals;
    mapping(address => uint256) public stakes;
    IERC20 public token;
    uint96 public immutable TASKS_LIMIT = 10000;
    uint96 public immutable unstakedLimit = 10000 * 10**2;
    uint16 public immutable FEE_BPS = 100;

    enum Status {
        Unfunded,
        Funded,
        Shipped,
        Approved,
        Claimed,
        Reclaimed,
        Disputed,
        Resolved,
        Cancelled
    }

    event DealOpened(bytes32 indexed dealId, address indexed exporter, address indexed importer, uint96 amount);
    event DealFunded(bytes32 indexed dealId, address indexed importer);
    event DealShipped(bytes32 indexed dealId, uint64 shippedAt);
    event DealApproved(bytes32 indexed dealId, address indexed signer);
    event DealClaimed(bytes32 indexed dealId, address indexed exporter);
    event DealReclaimed(bytes32 indexed dealId, address indexed importer);
    event DealDisputed(bytes32 indexed dealId, address indexed who);
    event DealResolved(bytes32 indexed dealId, uint16 resolutionBps, uint8 votes);
    event DealCancelled(bytes32 indexed dealId);
    event Staked(address indexed exporter, uint256 amount);
    event Unstaked(address indexed exporter, uint256 amount);

    constructor(address _token) Ownable(msg.sender) ReentrancyGuard() {
        token = IERC20(_token);
    }

    function openDeal(
        address importer,
        uint96 amount,
        uint64 exportDeadline,
        uint64 disputeWindow,
        address arbiter
    ) external returns (bytes32 dealId) {
        require(importer != address(0), "Importer required");
        require(amount > 0, "Amount required");
        require(exportDeadline > block.timestamp, "Deadline must be in the future");
        dealId = keccak256(
            abi.encodePacked(
                msg.sender,
                importer,
                amount,
                exportDeadline,
                disputeWindow,
                arbiter
            )
        );
        require(deals[dealId].exporter == address(0), "Deal exists");
        deals[dealId] = Deal({
            exporter: msg.sender,
            importer: importer,
            arbiter: arbiter,
            amount: amount,
            exportDeadline: exportDeadline,
            disputeWindow: disputeWindow,
            shippedAt: 0,
            disputedAt: 0,
            resolutionBps: 0,
            votes: 0,
            importerSigned: false,
            exporterSigned: false,
            status: uint8(Status.Unfunded)
        });
        emit DealOpened(dealId, msg.sender, importer, amount);
    }

    function fund(bytes32 dealId) external nonReentrant {
        Deal storage d = deals[dealId];
        require(msg.sender == d.importer, "Only importer");
        require(d.status == uint8(Status.Unfunded), "Not unfunded");
        require(block.timestamp < d.exportDeadline, "Expired");
        token.safeTransferFrom(msg.sender, address(this), d.amount);
        d.status = uint8(Status.Funded);
        emit DealFunded(dealId, msg.sender);
    }

    function getDeal(bytes32 dealId) external view returns (Deal memory) {
        return deals[dealId];
    }

    function markShipped(bytes32 dealId, bytes32 evidenceHash) external {
        Deal storage d = deals[dealId];
        require(msg.sender == d.exporter, "Only exporter");
        require(d.status == uint8(Status.Funded), "Not funded");
        d.shippedAt = uint64(block.timestamp);
        d.status = uint8(Status.Shipped);
        emit DealShipped(dealId, d.shippedAt);
    }

    function approve(bytes32 dealId) external {
        Deal storage d = deals[dealId];
        require(msg.sender == d.importer || msg.sender == d.arbiter, "Not authorized");
        require(d.status == uint8(Status.Shipped), "Not shipped");
        require(block.timestamp <= d.exportDeadline + d.disputeWindow, "Dispute window closed");
        if (msg.sender == d.importer) {
            d.importerSigned = true;
        }
        d.exporterSigned = true;
        d.status = uint8(Status.Approved);
        emit DealApproved(dealId, msg.sender);
    }

    function claimAfterDeadline(bytes32 dealId) external {
        Deal storage d = deals[dealId];
        require(msg.sender == d.exporter, "Only exporter");
        require(d.status == uint8(Status.Approved), "Not approved");
        require(block.timestamp > d.exportDeadline + d.disputeWindow, "In window");
        uint96 amount = d.amount;
        d.amount = 0;
        d.status = uint8(Status.Claimed);
        token.safeTransfer(msg.sender, amount);
        emit DealClaimed(dealId, msg.sender);
    }

    function reclaimIfNotShipped(bytes32 dealId) external {
        Deal storage d = deals[dealId];
        require(msg.sender == d.importer, "Only importer");
        require(d.status == uint8(Status.Funded), "Not funded");
        require(block.timestamp > d.exportDeadline, "Not expired");
        uint96 amount = d.amount;
        d.amount = 0;
        d.status = uint8(Status.Reclaimed);
        token.safeTransfer(msg.sender, amount);
        emit DealReclaimed(dealId, msg.sender);
    }

    function cancelUnfunded(bytes32 dealId) external {
        Deal storage d = deals[dealId];
        require(msg.sender == d.exporter || msg.sender == d.importer, "Not participant");
        require(d.status == uint8(Status.Unfunded), "Not unfunded");
        d.status = uint8(Status.Cancelled);
        emit DealCancelled(dealId);
    }

    function dispute(bytes32 dealId) external {
        Deal storage d = deals[dealId];
        require(msg.sender == d.exporter || msg.sender == d.importer || msg.sender == d.arbiter, "Not authorized");
        require(d.status == uint8(Status.Shipped), "Not shipped");
        require(block.timestamp <= d.exportDeadline + d.disputeWindow, "Window closed");
        d.disputedAt = uint64(block.timestamp);
        d.status = uint8(Status.Disputed);
        emit DealDisputed(dealId, msg.sender);
    }

    function signResolution(bytes32 dealId, uint16 resolutionBps) external {
        Deal storage d = deals[dealId];
        require(msg.sender == d.arbiter, "Only arbiter");
        require(d.status == uint8(Status.Disputed), "Not disputed");
        d.resolutionBps = resolutionBps;
        d.votes += 1;
        emit DealResolved(dealId, resolutionBps, d.votes);
    }

    function resolveTimeout(bytes32 dealId) external {
        Deal storage d = deals[dealId];
        // Only a deal that actually shipped (or went to dispute) can be force-settled here. A deal
        // that is funded but never shipped still belongs to the importer, who reclaims it after the
        // export deadline; settling it by timeout would pay the exporter for goods never sent.
        require(
            d.status == uint8(Status.Shipped) || d.status == uint8(Status.Disputed),
            "Not shipped or disputed"
        );
        require(block.timestamp > d.exportDeadline + 2 * d.disputeWindow, "Not resolved timeout");
        uint96 amount = d.amount;
        d.amount = 0;
        d.status = uint8(Status.Resolved);
        if (d.resolutionBps > 5000) {
            token.safeTransfer(d.importer, amount);
        } else {
            token.safeTransfer(d.exporter, amount);
        }
    }

    function stake(uint256 amount) external nonReentrant {
        require(stakes[msg.sender] + amount <= unstakedLimit, "Exceeds limit");
        stakes[msg.sender] += amount;
        token.safeTransferFrom(msg.sender, address(this), amount);
        emit Staked(msg.sender, amount);
    }

    function unstake(uint256 amount) external nonReentrant {
        require(stakes[msg.sender] >= amount, "Insufficient stake");
        stakes[msg.sender] -= amount;
        token.safeTransfer(msg.sender, amount);
        emit Unstaked(msg.sender, amount);
    }

    function creditInfo(address exporter) external view returns (uint256 staked) {
        return stakes[exporter];
    }
}
