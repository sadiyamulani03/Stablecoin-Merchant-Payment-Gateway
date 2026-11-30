// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {TradeEscrow} from "../src/TradeEscrow.sol";
import {MockDDSC} from "../src/MockDDSC.sol";
import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

/// @dev Reenters approve() from inside the token transfer to prove the guard holds.
contract ReenteringToken is ERC20 {
    TradeEscrow public escrow;
    bytes32 public target;
    bool public armed;

    constructor() ERC20("Reenter", "RE") {}

    function decimals() public pure override returns (uint8) {
        return 2;
    }

    function mint(address to, uint256 amount) external {
        _mint(to, amount);
    }

    function setTarget(TradeEscrow escrow_, bytes32 target_) external {
        escrow = escrow_;
        target = target_;
    }

    function arm() external {
        armed = true;
    }

    function _update(address from, address to, uint256 value) internal override {
        super._update(from, to, value);
        if (armed && to != address(0)) {
            armed = false;
            escrow.approve(target);
        }
    }
}

/// @dev Takes a cut on every transfer, like a fee-on-transfer token.
contract FeeOnTransferToken is ERC20 {
    constructor() ERC20("Fee", "FEE") {}

    function decimals() public pure override returns (uint8) {
        return 2;
    }

    function mint(address to, uint256 amount) external {
        _mint(to, amount);
    }

    function _update(address from, address to, uint256 value) internal override {
        if (from != address(0) && to != address(0)) {
            uint256 fee = value / 100;
            super._update(from, address(0xdead), fee);
            value -= fee;
        }
        super._update(from, to, value);
    }
}

contract TradeEscrowTest is Test {
    TradeEscrow escrow;
    MockDDSC token;
    address exporter = makeAddr("exporter");
    address importer = makeAddr("importer");
    address arbiter = makeAddr("arbiter");
    address treasury = makeAddr("treasury");
    address stranger = makeAddr("stranger");

    uint96 constant AMOUNT = 100_000; // 1000.00 mDDSC at 2 decimals
    uint256 constant IMPORTER_FUNDS = 10_000_000;
    uint64 constant DEADLINE_DAYS = 30;
    uint64 constant WINDOW_DAYS = 7;
    uint16 constant FEE_BPS = 100;

    function setUp() public {
        vm.warp(1_800_000_000);
        token = new MockDDSC();
        escrow = new TradeEscrow(address(token), treasury, FEE_BPS);
        token.mint(importer, IMPORTER_FUNDS);
        vm.prank(importer);
        token.approve(address(escrow), type(uint256).max);
    }

    // ------------------------------------------------------------------
    // Helpers
    // ------------------------------------------------------------------

    function _deadline() internal view returns (uint64) {
        return uint64(block.timestamp) + DEADLINE_DAYS * 1 days;
    }

    function _window() internal pure returns (uint64) {
        return WINDOW_DAYS * 1 days;
    }

    function _open(address who, bytes32 salt) internal returns (bytes32) {
        vm.prank(who);
        return escrow.openDeal(importer, AMOUNT, _deadline(), _window(), arbiter, salt);
    }

    function _open() internal returns (bytes32) {
        return _open(exporter, bytes32(uint256(1)));
    }

    function _fundAndShip() internal returns (bytes32 dealId) {
        dealId = _open();
        vm.prank(importer);
        escrow.fund(dealId);
        vm.prank(exporter);
        escrow.markShipped(dealId, keccak256("bill-of-lading"));
    }

    function _status(bytes32 dealId) internal view returns (TradeEscrow.Status) {
        return escrow.getDeal(dealId).status;
    }

    // ------------------------------------------------------------------
    // openDeal
    // ------------------------------------------------------------------

    function test_OpenDealStoresDeal() public {
        bytes32 dealId = _open();
        TradeEscrow.Deal memory d = escrow.getDeal(dealId);

        assertEq(d.exporter, exporter);
        assertEq(d.importer, importer);
        assertEq(d.arbiter, arbiter);
        assertEq(d.treasury, treasury);
        assertEq(d.amount, AMOUNT);
        assertEq(d.feeBps, FEE_BPS);
        assertEq(d.exportDeadline, _deadline());
        assertEq(d.disputeWindow, _window());
        assertEq(uint256(d.status), uint256(TradeEscrow.Status.Unfunded));
        assertTrue(escrow.dealExists(dealId));
    }

    function test_OpenDealIdMatchesView() public {
        uint64 dl = _deadline();
        uint64 win = _window();
        bytes32 expected = escrow.computeDealId(exporter, importer, AMOUNT, dl, win, arbiter, bytes32("s"));
        vm.prank(exporter);
        bytes32 actual = escrow.openDeal(importer, AMOUNT, dl, win, arbiter, bytes32("s"));
        assertEq(actual, expected);
    }

    function test_OpenDealAllowsReuseAfterCancelWithNewSalt() public {
        bytes32 first = _open();
        vm.prank(exporter);
        escrow.cancelUnfunded(first);
        bytes32 second = _open(exporter, bytes32(uint256(2)));
        assertTrue(first != second);
        assertEq(uint256(_status(first)), uint256(TradeEscrow.Status.Cancelled));
        assertEq(uint256(_status(second)), uint256(TradeEscrow.Status.Unfunded));
    }

    function test_OpenDealRejectsDuplicateSalt() public {
        _open();
        vm.prank(exporter);
        vm.expectRevert(TradeEscrow.DealExists.selector);
        escrow.openDeal(importer, AMOUNT, _deadline(), _window(), arbiter, bytes32(uint256(1)));
    }

    function test_OpenDealRejectsZeroImporter() public {
        vm.prank(exporter);
        vm.expectRevert(TradeEscrow.ZeroAddress.selector);
        escrow.openDeal(address(0), AMOUNT, _deadline(), _window(), arbiter, bytes32(0));
    }

    function test_OpenDealRejectsZeroArbiter() public {
        vm.prank(exporter);
        vm.expectRevert(TradeEscrow.ZeroAddress.selector);
        escrow.openDeal(importer, AMOUNT, _deadline(), _window(), address(0), bytes32(0));
    }

    function test_OpenDealRejectsSelfDeal() public {
        vm.prank(exporter);
        vm.expectRevert(TradeEscrow.PartiesNotDistinct.selector);
        escrow.openDeal(exporter, AMOUNT, _deadline(), _window(), arbiter, bytes32(0));
    }

    function test_OpenDealRejectsArbiterEqualToImporter() public {
        vm.prank(exporter);
        vm.expectRevert(TradeEscrow.PartiesNotDistinct.selector);
        escrow.openDeal(importer, AMOUNT, _deadline(), _window(), importer, bytes32(0));
    }

    function test_OpenDealRejectsArbiterEqualToExporter() public {
        vm.prank(exporter);
        vm.expectRevert(TradeEscrow.PartiesNotDistinct.selector);
        escrow.openDeal(importer, AMOUNT, _deadline(), _window(), exporter, bytes32(0));
    }

    function test_OpenDealRejectsZeroAmount() public {
        vm.prank(exporter);
        vm.expectRevert(TradeEscrow.AmountZero.selector);
        escrow.openDeal(importer, 0, _deadline(), _window(), arbiter, bytes32(0));
    }

    function test_OpenDealRejectsPastDeadline() public {
        vm.prank(exporter);
        vm.expectRevert(TradeEscrow.DeadlineInPast.selector);
        escrow.openDeal(importer, AMOUNT, uint64(block.timestamp), _window(), arbiter, bytes32(0));
    }

    function test_OpenDealRejectsFarDeadline() public {
        vm.prank(exporter);
        vm.expectRevert(TradeEscrow.DeadlineTooFar.selector);
        escrow.openDeal(importer, AMOUNT, uint64(block.timestamp + 366 days), _window(), arbiter, bytes32(0));
    }

    function test_OpenDealRejectsLongWindow() public {
        vm.prank(exporter);
        vm.expectRevert(TradeEscrow.DisputeWindowTooLong.selector);
        escrow.openDeal(importer, AMOUNT, _deadline(), 91 days, arbiter, bytes32(0));
    }

    // ------------------------------------------------------------------
    // fund
    // ------------------------------------------------------------------

    function test_FundPullsAmount() public {
        bytes32 dealId = _open();
        vm.prank(importer);
        escrow.fund(dealId);

        assertEq(token.balanceOf(importer), IMPORTER_FUNDS - AMOUNT);
        assertEq(token.balanceOf(address(escrow)), AMOUNT);
        assertEq(uint256(_status(dealId)), uint256(TradeEscrow.Status.Funded));
    }

    function test_FundRejectsNonImporter() public {
        bytes32 dealId = _open();
        vm.prank(exporter);
        vm.expectRevert(TradeEscrow.NotImporter.selector);
        escrow.fund(dealId);
    }

    function test_FundRejectsUnknownDeal() public {
        vm.prank(importer);
        vm.expectRevert(TradeEscrow.DealNotFound.selector);
        escrow.fund(bytes32(uint256(999)));
    }

    function test_FundTwiceReverts() public {
        bytes32 dealId = _open();
        vm.prank(importer);
        escrow.fund(dealId);
        vm.prank(importer);
        vm.expectRevert(
            abi.encodeWithSelector(
                TradeEscrow.WrongStatus.selector,
                TradeEscrow.Status.Unfunded,
                TradeEscrow.Status.Funded
            )
        );
        escrow.fund(dealId);
    }

    function test_FundAfterDeadlineReverts() public {
        bytes32 dealId = _open();
        vm.warp(_deadline() + 1);
        vm.prank(importer);
        vm.expectRevert(TradeEscrow.Expired.selector);
        escrow.fund(dealId);
    }

    function test_FundRejectsFeeOnTransferToken() public {
        FeeOnTransferToken fot = new FeeOnTransferToken();
        TradeEscrow e2 = new TradeEscrow(address(fot), treasury, FEE_BPS);
        fot.mint(importer, 1_000_000);
        vm.prank(importer);
        fot.approve(address(e2), type(uint256).max);

        vm.prank(exporter);
        bytes32 dealId = e2.openDeal(importer, AMOUNT, _deadline(), _window(), arbiter, bytes32(0));
        vm.prank(importer);
        vm.expectRevert();
        e2.fund(dealId);
    }

    // ------------------------------------------------------------------
    // ship / approve
    // ------------------------------------------------------------------

    function test_MarkShippedStoresEvidence() public {
        bytes32 dealId = _open();
        vm.prank(importer);
        escrow.fund(dealId);
        bytes32 evidence = keccak256("BL-1");
        vm.prank(exporter);
        escrow.markShipped(dealId, evidence);

        TradeEscrow.Deal memory d = escrow.getDeal(dealId);
        assertEq(d.evidenceHash, evidence);
        assertEq(d.shippedAt, uint64(block.timestamp));
        assertEq(uint256(d.status), uint256(TradeEscrow.Status.Shipped));
    }

    function test_MarkShippedRejectsNonExporter() public {
        bytes32 dealId = _open();
        vm.prank(importer);
        escrow.fund(dealId);
        vm.prank(importer);
        vm.expectRevert(TradeEscrow.NotExporter.selector);
        escrow.markShipped(dealId, bytes32(0));
    }

    function test_MarkShippedRejectsUnfunded() public {
        bytes32 dealId = _open();
        vm.prank(exporter);
        vm.expectRevert(
            abi.encodeWithSelector(
                TradeEscrow.WrongStatus.selector,
                TradeEscrow.Status.Funded,
                TradeEscrow.Status.Unfunded
            )
        );
        escrow.markShipped(dealId, bytes32(0));
    }

    function test_ApprovePaysExporterImmediately() public {
        bytes32 dealId = _fundAndShip();
        vm.prank(importer);
        escrow.approve(dealId);

        uint96 fee = uint96((uint256(AMOUNT) * FEE_BPS) / 10_000);
        assertEq(token.balanceOf(exporter), AMOUNT - fee);
        assertEq(token.balanceOf(treasury), fee);
        assertEq(token.balanceOf(address(escrow)), 0);
        assertEq(uint256(_status(dealId)), uint256(TradeEscrow.Status.Settled));
    }

    function test_ApproveByArbiterPaysImmediately() public {
        bytes32 dealId = _fundAndShip();
        vm.prank(arbiter);
        escrow.approve(dealId);
        assertGt(token.balanceOf(exporter), 0);
        assertEq(uint256(_status(dealId)), uint256(TradeEscrow.Status.Settled));
    }

    function test_ApproveRejectsStranger() public {
        bytes32 dealId = _fundAndShip();
        vm.prank(stranger);
        vm.expectRevert(TradeEscrow.NotParticipant.selector);
        escrow.approve(dealId);
    }

    function test_ApproveRejectsUnshipped() public {
        bytes32 dealId = _open();
        vm.prank(importer);
        escrow.fund(dealId);
        vm.prank(importer);
        vm.expectRevert(
            abi.encodeWithSelector(
                TradeEscrow.WrongStatus.selector,
                TradeEscrow.Status.Shipped,
                TradeEscrow.Status.Funded
            )
        );
        escrow.approve(dealId);
    }

    function test_ApproveRejectsAfterWindow() public {
        bytes32 dealId = _fundAndShip();
        vm.warp(_deadline() + _window() + 1);
        vm.prank(importer);
        vm.expectRevert(TradeEscrow.WindowClosed.selector);
        escrow.approve(dealId);
    }

    function test_ApproveTwiceReverts() public {
        bytes32 dealId = _fundAndShip();
        vm.prank(importer);
        escrow.approve(dealId);
        vm.prank(importer);
        vm.expectRevert();
        escrow.approve(dealId);
    }

    // ------------------------------------------------------------------
    // claim / reclaim / cancel
    // ------------------------------------------------------------------

    function test_ClaimAfterDeadline() public {
        bytes32 dealId = _fundAndShip();
        vm.warp(_deadline() + _window() + 1);
        vm.prank(exporter);
        escrow.claimAfterDeadline(dealId);

        uint96 fee = uint96((uint256(AMOUNT) * FEE_BPS) / 10_000);
        assertEq(token.balanceOf(exporter), AMOUNT - fee);
        assertEq(token.balanceOf(treasury), fee);
        assertEq(uint256(_status(dealId)), uint256(TradeEscrow.Status.Settled));
    }

    function test_ClaimBeforeWindowReverts() public {
        bytes32 dealId = _fundAndShip();
        vm.prank(exporter);
        vm.expectRevert(TradeEscrow.Expired.selector);
        escrow.claimAfterDeadline(dealId);
    }

    function test_ClaimRejectsNonExporter() public {
        bytes32 dealId = _fundAndShip();
        vm.warp(_deadline() + _window() + 1);
        vm.prank(importer);
        vm.expectRevert(TradeEscrow.NotExporter.selector);
        escrow.claimAfterDeadline(dealId);
    }

    function test_ReclaimRefundsInFullWithoutFee() public {
        bytes32 dealId = _open();
        vm.prank(importer);
        escrow.fund(dealId);
        vm.warp(_deadline() + 1);
        vm.prank(importer);
        escrow.reclaimIfNotShipped(dealId);

        assertEq(token.balanceOf(importer), IMPORTER_FUNDS);
        assertEq(token.balanceOf(treasury), 0);
        assertEq(uint256(_status(dealId)), uint256(TradeEscrow.Status.Settled));
    }

    function test_ReclaimBeforeDeadlineReverts() public {
        bytes32 dealId = _open();
        vm.prank(importer);
        escrow.fund(dealId);
        vm.prank(importer);
        vm.expectRevert(TradeEscrow.NotExpired.selector);
        escrow.reclaimIfNotShipped(dealId);
    }

    function test_ReclaimRejectsNonImporter() public {
        bytes32 dealId = _open();
        vm.prank(importer);
        escrow.fund(dealId);
        vm.warp(_deadline() + 1);
        vm.prank(exporter);
        vm.expectRevert(TradeEscrow.NotImporter.selector);
        escrow.reclaimIfNotShipped(dealId);
    }

    function test_ReclaimRejectsShippedDeal() public {
        bytes32 dealId = _fundAndShip();
        vm.warp(_deadline() + 1);
        vm.prank(importer);
        vm.expectRevert();
        escrow.reclaimIfNotShipped(dealId);
    }

    function test_CancelUnfunded() public {
        bytes32 dealId = _open();
        vm.prank(importer);
        escrow.cancelUnfunded(dealId);
        assertEq(uint256(_status(dealId)), uint256(TradeEscrow.Status.Cancelled));
    }

    function test_CancelRejectsStranger() public {
        bytes32 dealId = _open();
        vm.prank(stranger);
        vm.expectRevert(TradeEscrow.NotParticipant.selector);
        escrow.cancelUnfunded(dealId);
    }

    function test_CancelRejectsFundedDeal() public {
        bytes32 dealId = _open();
        vm.prank(importer);
        escrow.fund(dealId);
        vm.prank(importer);
        vm.expectRevert();
        escrow.cancelUnfunded(dealId);
    }

    // ------------------------------------------------------------------
    // dispute / resolve
    // ------------------------------------------------------------------

    function test_DisputeByEachParty() public {
        bytes32 dealId = _fundAndShip();
        vm.prank(importer);
        escrow.dispute(dealId);
        assertEq(uint256(_status(dealId)), uint256(TradeEscrow.Status.Disputed));
        assertEq(escrow.getDeal(dealId).disputedAt, uint64(block.timestamp));
    }

    function test_DisputeRejectsStranger() public {
        bytes32 dealId = _fundAndShip();
        vm.prank(stranger);
        vm.expectRevert(TradeEscrow.NotParticipant.selector);
        escrow.dispute(dealId);
    }

    function test_DisputeRejectsAfterWindow() public {
        bytes32 dealId = _fundAndShip();
        vm.warp(_deadline() + _window() + 1);
        vm.prank(importer);
        vm.expectRevert(TradeEscrow.WindowClosed.selector);
        escrow.dispute(dealId);
    }

    function test_ResolveSplitsProRata() public {
        bytes32 dealId = _fundAndShip();
        vm.prank(importer);
        escrow.dispute(dealId);

        vm.prank(arbiter);
        escrow.resolve(dealId, 3_000); // importer 30%, exporter 70%

        uint256 grossExporter = (uint256(AMOUNT) * 7_000) / 10_000;
        uint256 fee = (grossExporter * FEE_BPS) / 10_000;
        assertEq(token.balanceOf(exporter), grossExporter - fee);
        assertEq(token.balanceOf(importer), IMPORTER_FUNDS - AMOUNT + (AMOUNT - grossExporter));
        assertEq(token.balanceOf(treasury), fee);
        assertEq(token.balanceOf(address(escrow)), 0);
    }

    function test_ResolveFullRefundToImporterTakesNoFee() public {
        bytes32 dealId = _fundAndShip();
        vm.prank(importer);
        escrow.dispute(dealId);
        vm.prank(arbiter);
        escrow.resolve(dealId, 10_000);

        assertEq(token.balanceOf(importer), IMPORTER_FUNDS);
        assertEq(token.balanceOf(exporter), 0);
        assertEq(token.balanceOf(treasury), 0);
    }

    function test_ResolveFullPayoutToExporter() public {
        bytes32 dealId = _fundAndShip();
        vm.prank(importer);
        escrow.dispute(dealId);
        vm.prank(arbiter);
        escrow.resolve(dealId, 0);

        uint96 fee = uint96((uint256(AMOUNT) * FEE_BPS) / 10_000);
        assertEq(token.balanceOf(exporter), AMOUNT - fee);
    }

    function test_ResolveRejectsNonArbiter() public {
        bytes32 dealId = _fundAndShip();
        vm.prank(importer);
        escrow.dispute(dealId);
        vm.prank(importer);
        vm.expectRevert(TradeEscrow.NotArbiter.selector);
        escrow.resolve(dealId, 5_000);
    }

    function test_ResolveRejectsUndisputed() public {
        bytes32 dealId = _fundAndShip();
        vm.prank(arbiter);
        vm.expectRevert();
        escrow.resolve(dealId, 5_000);
    }

    function test_ResolveRejectsBpsAbove10000() public {
        bytes32 dealId = _fundAndShip();
        vm.prank(importer);
        escrow.dispute(dealId);
        vm.prank(arbiter);
        vm.expectRevert(TradeEscrow.ResolutionTooHigh.selector);
        escrow.resolve(dealId, 10_001);
    }

    function test_ResolveTwiceReverts() public {
        bytes32 dealId = _fundAndShip();
        vm.prank(importer);
        escrow.dispute(dealId);
        vm.prank(arbiter);
        escrow.resolve(dealId, 5_000);
        vm.prank(arbiter);
        vm.expectRevert();
        escrow.resolve(dealId, 4_000);
    }

    // ------------------------------------------------------------------
    // resolveTimeout
    // ------------------------------------------------------------------

    function test_TimeoutPaysExporterForAbandonedShipment() public {
        bytes32 dealId = _fundAndShip();
        vm.warp(_deadline() + _window() + 1);
        escrow.resolveTimeout(dealId);
        assertEq(uint256(_status(dealId)), uint256(TradeEscrow.Status.Settled));
        assertGt(token.balanceOf(exporter), 0);
    }

    function test_TimeoutEarlyReverts() public {
        bytes32 dealId = _fundAndShip();
        vm.expectRevert(TradeEscrow.TimeoutNotReached.selector);
        escrow.resolveTimeout(dealId);
    }

    function test_TimeoutPaysExporterForUnresolvedDispute() public {
        bytes32 dealId = _fundAndShip();
        vm.prank(importer);
        escrow.dispute(dealId);
        vm.warp(_deadline() + 2 * _window() + 1);
        escrow.resolveTimeout(dealId);
        assertGt(token.balanceOf(exporter), 0);
    }

    function test_TimeoutRejectsUnfundedDeal() public {
        bytes32 dealId = _open();
        vm.warp(_deadline() + 2 * _window() + 1);
        vm.expectRevert();
        escrow.resolveTimeout(dealId);
    }

    // ------------------------------------------------------------------
    // fee, treasury, pause
    // ------------------------------------------------------------------

    function test_FeeSnapshotIsAppliedToLaterFeeChanges() public {
        bytes32 dealId = _open();
        vm.prank(importer);
        escrow.fund(dealId);
        vm.prank(exporter);
        escrow.markShipped(dealId, bytes32(0));

        escrow.setFeeBps(500);
        vm.prank(importer);
        escrow.approve(dealId);

        uint96 fee = uint96((uint256(AMOUNT) * FEE_BPS) / 10_000);
        assertEq(token.balanceOf(treasury), fee, "old deals keep their snapshotted fee");
    }

    function test_SetFeeCapped() public {
        vm.expectRevert(TradeEscrow.FeeTooHigh.selector);
        escrow.setFeeBps(501);
    }

    function test_SetFeeOnlyOwner() public {
        vm.prank(stranger);
        vm.expectRevert();
        escrow.setFeeBps(100);
    }

    function test_SetTreasuryRejectsZero() public {
        vm.expectRevert(TradeEscrow.ZeroAddress.selector);
        escrow.setTreasury(address(0));
    }

    function test_PauseBlocksOnlyNewDeals() public {
        bytes32 dealId = _fundAndShip();
        escrow.pause();

        vm.prank(exporter);
        vm.expectRevert();
        escrow.openDeal(importer, AMOUNT, _deadline(), _window(), arbiter, bytes32("p"));

        vm.prank(importer);
        escrow.approve(dealId);
        assertEq(token.balanceOf(address(escrow)), 0, "live deal still settles while paused");
    }

    function test_OnlyOwnerCanPause() public {
        vm.prank(stranger);
        vm.expectRevert();
        escrow.pause();
    }

    function test_UnpauseRestoresOpening() public {
        escrow.pause();
        escrow.unpause();
        bytes32 dealId = _open();
        assertEq(uint256(_status(dealId)), uint256(TradeEscrow.Status.Unfunded));
    }

    function test_SetTreasuryRedirectsFutureFees() public {
        address newTreasury = makeAddr("treasury2");
        escrow.setTreasury(newTreasury);
        assertEq(escrow.treasury(), newTreasury);

        bytes32 dealId = _fundAndShip();
        vm.prank(importer);
        escrow.approve(dealId);
        assertGt(token.balanceOf(newTreasury), 0);
    }

    function test_SetFeeBpsUpdatesNewDeals() public {
        escrow.setFeeBps(250);
        bytes32 dealId = _open();
        assertEq(escrow.getDeal(dealId).feeBps, 250);
        assertEq(escrow.feeBps(), 250);
    }

    function test_DealExistsFalseForUnknownId() public view {
        assertFalse(escrow.dealExists(bytes32(uint256(1234))));
    }

    function test_PreviewRejectsHighBps() public {
        vm.expectRevert(TradeEscrow.ResolutionTooHigh.selector);
        escrow.previewSettlement(100, 10_001, 100, true);
    }

    function test_ResolveTimeoutRejectsSettledDeal() public {
        bytes32 dealId = _fundAndShip();
        vm.prank(importer);
        escrow.approve(dealId);
        vm.warp(_deadline() + 3 * _window());
        vm.expectRevert();
        escrow.resolveTimeout(dealId);
    }

    // ------------------------------------------------------------------
    // reentrancy
    // ------------------------------------------------------------------

    function test_ReentrantApproveIsBlocked() public {
        ReenteringToken rt = new ReenteringToken();
        TradeEscrow e2 = new TradeEscrow(address(rt), treasury, 0);
        rt.mint(importer, 1_000_000);
        vm.prank(importer);
        rt.approve(address(e2), type(uint256).max);

        vm.prank(exporter);
        bytes32 dealId = e2.openDeal(importer, AMOUNT, _deadline(), _window(), arbiter, bytes32(0));
        vm.prank(importer);
        e2.fund(dealId);
        vm.prank(exporter);
        e2.markShipped(dealId, bytes32(0));

        rt.setTarget(e2, dealId);
        rt.arm();
        vm.prank(importer);
        // The nested approve() hits the guard, so the whole payout reverts instead of paying twice.
        vm.expectRevert();
        e2.approve(dealId);
        assertEq(uint256(e2.getDeal(dealId).status), uint256(TradeEscrow.Status.Shipped));
        assertEq(rt.balanceOf(address(e2)), AMOUNT);
    }

    // ------------------------------------------------------------------
    // fuzz
    // ------------------------------------------------------------------

    function testFuzz_SplitNeverStrandsDust(uint96 amount, uint16 bps, uint16 fee) public {
        bps = uint16(bound(bps, 0, 10_000));
        fee = uint16(bound(fee, 0, 500));
        (uint96 toExporter, uint96 toImporter, uint96 feeAmount) = escrow.previewSettlement(
            amount,
            bps,
            fee,
            true
        );
        assertEq(uint256(toExporter) + toImporter + feeAmount, uint256(amount));
    }

    function testFuzz_FeeNeverExceedsCap(uint96 amount) public {
        (uint96 toExporter,, uint96 feeAmount) = escrow.previewSettlement(amount, 0, 500, true);
        assertLe(uint256(feeAmount) * 10_000, uint256(amount) * 500);
        assertEq(uint256(toExporter), uint256(amount) - feeAmount);
    }

    function testFuzz_OpenDealAcceptsValidBounds(
        uint96 amount,
        uint32 deadlineSecs,
        uint32 windowSecs
    ) public {
        amount = uint96(bound(amount, 1, type(uint96).max));
        uint64 deadline = uint64(block.timestamp + bound(deadlineSecs, 1, uint256(escrow.MAX_DEADLINE_SECONDS())));
        uint64 window = uint64(bound(windowSecs, 0, uint256(escrow.MAX_DISPUTE_WINDOW())));

        vm.prank(exporter);
        bytes32 dealId = escrow.openDeal(importer, amount, deadline, window, arbiter, bytes32("f"));
        assertEq(escrow.getDeal(dealId).amount, amount);
    }

}

/// @dev Drives random-but-valid lifecycle actions so the invariant sees real transitions.
contract EscrowHandler is Test {
    TradeEscrow public escrow;
    MockDDSC public token;
    address public importer;
    address public exporter;
    address public arbiter;
    bytes32[] public ids;
    uint256 public salt;

    constructor(TradeEscrow escrow_, MockDDSC token_, address importer_, address exporter_, address arbiter_) {
        escrow = escrow_;
        token = token_;
        importer = importer_;
        exporter = exporter_;
        arbiter = arbiter_;
    }

    function open(uint96 amount, uint32 windowSecs) external {
        amount = uint96(bound(amount, 1, 50_000));
        uint64 deadline = uint64(block.timestamp + 30 days);
        uint64 window = uint64(bound(windowSecs, 0, uint256(escrow.MAX_DISPUTE_WINDOW())));
        vm.prank(exporter);
        ids.push(escrow.openDeal(importer, amount, deadline, window, arbiter, bytes32(++salt)));
    }

    function fund(uint256 i) external {
        if (ids.length == 0) return;
        bytes32 id = ids[i % ids.length];
        if (uint256(escrow.getDeal(id).status) != uint256(TradeEscrow.Status.Unfunded)) return;
        vm.prank(importer);
        escrow.fund(id);
    }

    function ship(uint256 i) external {
        if (ids.length == 0) return;
        bytes32 id = ids[i % ids.length];
        if (uint256(escrow.getDeal(id).status) != uint256(TradeEscrow.Status.Funded)) return;
        vm.prank(exporter);
        escrow.markShipped(id, keccak256("evidence"));
    }

    function approveDeal(uint256 i) external {
        if (ids.length == 0) return;
        bytes32 id = ids[i % ids.length];
        if (uint256(escrow.getDeal(id).status) != uint256(TradeEscrow.Status.Shipped)) return;
        vm.prank(importer);
        escrow.approve(id);
    }

    function disputeAndResolve(uint256 i, uint16 bps) external {
        if (ids.length == 0) return;
        bytes32 id = ids[i % ids.length];
        if (uint256(escrow.getDeal(id).status) != uint256(TradeEscrow.Status.Shipped)) return;
        vm.prank(importer);
        escrow.dispute(id);
        vm.prank(arbiter);
        escrow.resolve(id, uint16(bound(bps, 0, 10_000)));
    }

    function dealCount() external view returns (uint256) {
        return ids.length;
    }
}

contract TradeEscrowInvariantTest is Test {
    TradeEscrow escrow;
    MockDDSC token;
    EscrowHandler handler;
    address exporter = makeAddr("i_exporter");
    address importer = makeAddr("i_importer");
    address arbiter = makeAddr("i_arbiter");

    function setUp() public {
        token = new MockDDSC();
        escrow = new TradeEscrow(address(token), makeAddr("i_treasury"), 100);
        token.mint(importer, 100_000_000);
        vm.prank(importer);
        token.approve(address(escrow), type(uint256).max);

        handler = new EscrowHandler(escrow, token, importer, exporter, arbiter);
        targetContract(address(handler));
    }

    /// @notice Escrow balance always equals the sum of every opened deal's unspent amount.
    function invariant_BalanceEqualsSumOfLiveDeals() public view {
        uint256 sum;
        uint256 count = handler.dealCount();
        for (uint256 i = 0; i < count; i++) {
            TradeEscrow.Deal memory d = escrow.getDeal(handler.ids(i));
            // Only funded money sits in the escrow contract.
            if (
                d.status == TradeEscrow.Status.Funded ||
                d.status == TradeEscrow.Status.Shipped ||
                d.status == TradeEscrow.Status.Disputed
            ) {
                sum += d.amount;
            }
        }
        assertEq(token.balanceOf(address(escrow)), sum);
    }

    /// @notice No deal can ever be settled twice: settled deals carry a zero amount.
    function invariant_SettledDealsAreEmpty() public view {
        uint256 count = handler.dealCount();
        for (uint256 i = 0; i < count; i++) {
            TradeEscrow.Deal memory d = escrow.getDeal(handler.ids(i));
            if (d.status == TradeEscrow.Status.Settled) assertEq(d.amount, 0);
        }
    }
}
