// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Test} from "forge-std/Test.sol";
import {TradeEscrow} from "../src/TradeEscrow.sol";
import {MockDDSC} from "../src/MockDDSC.sol";

contract TradeEscrowTest is Test {
    TradeEscrow escrow;
    MockDDSC token;
    address exporter = makeAddr("exporter");
    address importer = makeAddr("importer");
    address arbiter = makeAddr("arbiter");

    uint96 constant AMOUNT = 1000; // 10.00 mDDSC (the token uses 2 decimals)
    uint256 constant IMPORTER_FUNDS = 100_000;
    uint64 constant DEADLINE_DAYS = 30;
    uint64 constant WINDOW_DAYS = 7;

    function setUp() public {
        // Start at a realistic chain timestamp so deadlines behave like Amoy (block.timestamp is 1 by default).
        vm.warp(1_800_000_000);

        token = new MockDDSC();
        escrow = new TradeEscrow(address(token));
        token.mint(importer, IMPORTER_FUNDS);
        vm.prank(importer);
        token.approve(address(escrow), type(uint256).max);
    }

    function _exportDeadline() internal view returns (uint64) {
        return uint64(block.timestamp) + DEADLINE_DAYS * 1 days;
    }

    function _disputeWindow() internal pure returns (uint64) {
        return WINDOW_DAYS * 1 days;
    }

    function _open() internal returns (bytes32 dealId) {
        vm.prank(exporter);
        dealId = escrow.openDeal(importer, AMOUNT, _exportDeadline(), _disputeWindow(), arbiter);
    }

    function test_OpenDealStoresAmountAndParties() public {
        bytes32 dealId = _open();
        TradeEscrow.Deal memory d = escrow.getDeal(dealId);

        assertEq(uint256(d.amount), AMOUNT);
        assertEq(d.exporter, exporter);
        assertEq(d.importer, importer);
        assertEq(d.arbiter, arbiter);
        assertEq(uint256(d.exportDeadline), _exportDeadline());
        assertEq(uint256(d.disputeWindow), _disputeWindow());
        assertEq(uint256(d.status), uint256(TradeEscrow.Status.Unfunded));
    }

    function test_OpenDealRejectsPastDeadline() public {
        vm.prank(exporter);
        vm.expectRevert("Deadline must be in the future");
        escrow.openDeal(importer, AMOUNT, uint64(block.timestamp - 1), _disputeWindow(), arbiter);
    }

    function test_OpenDealRejectsZeroAmount() public {
        vm.prank(exporter);
        vm.expectRevert("Amount required");
        escrow.openDeal(importer, 0, _exportDeadline(), _disputeWindow(), arbiter);
    }

    function test_FundPullsAmountFromImporter() public {
        bytes32 dealId = _open();

        vm.prank(importer);
        escrow.fund(dealId);

        assertEq(token.balanceOf(importer), IMPORTER_FUNDS - AMOUNT);
        assertEq(token.balanceOf(address(escrow)), AMOUNT);

        TradeEscrow.Deal memory d = escrow.getDeal(dealId);
        assertEq(uint256(d.amount), AMOUNT);
        assertEq(uint256(d.status), uint256(TradeEscrow.Status.Funded));
    }

    function test_FundRequiresAllowance() public {
        bytes32 dealId = _open();
        vm.prank(importer);
        token.approve(address(escrow), 0);

        vm.prank(importer);
        vm.expectRevert();
        escrow.fund(dealId);
    }

    function test_FundRejectsNonImporter() public {
        bytes32 dealId = _open();

        vm.prank(exporter);
        vm.expectRevert("Only importer");
        escrow.fund(dealId);
    }

    function test_FundTwiceReverts() public {
        bytes32 dealId = _open();
        vm.prank(importer);
        escrow.fund(dealId);

        vm.prank(importer);
        vm.expectRevert("Not unfunded");
        escrow.fund(dealId);
    }

    function test_HappyPathThroughClaim() public {
        bytes32 dealId = _open();

        vm.prank(importer);
        escrow.fund(dealId);

        vm.prank(exporter);
        escrow.markShipped(dealId, keccak256("bill-of-lading"));

        vm.prank(importer);
        escrow.approve(dealId);

        TradeEscrow.Deal memory approved = escrow.getDeal(dealId);
        assertEq(uint256(approved.status), uint256(TradeEscrow.Status.Approved));

        vm.warp(uint256(approved.exportDeadline + approved.disputeWindow) + 1);

        vm.prank(exporter);
        escrow.claimAfterDeadline(dealId);

        assertEq(token.balanceOf(exporter), AMOUNT);
        assertEq(token.balanceOf(address(escrow)), 0);
        assertEq(
            uint256(escrow.getDeal(dealId).status),
            uint256(TradeEscrow.Status.Claimed)
        );
    }

    function test_ImporterReclaimsAfterDeadline() public {
        bytes32 dealId = _open();

        vm.prank(importer);
        escrow.fund(dealId);

        vm.warp(_exportDeadline() + 1);

        vm.prank(importer);
        escrow.reclaimIfNotShipped(dealId);

        assertEq(token.balanceOf(importer), IMPORTER_FUNDS);
        assertEq(
            uint256(escrow.getDeal(dealId).status),
            uint256(TradeEscrow.Status.Reclaimed)
        );
    }

    function test_CancelUnfundedDeal() public {
        bytes32 dealId = _open();

        vm.prank(exporter);
        escrow.cancelUnfunded(dealId);

        assertEq(
            uint256(escrow.getDeal(dealId).status),
            uint256(TradeEscrow.Status.Cancelled)
        );
    }

    function test_ClaimBeforeWindowClosesReverts() public {
        bytes32 dealId = _open();
        vm.prank(importer);
        escrow.fund(dealId);
        vm.prank(exporter);
        escrow.markShipped(dealId, keccak256("bill-of-lading"));
        vm.prank(importer);
        escrow.approve(dealId);

        vm.prank(exporter);
        vm.expectRevert("In window");
        escrow.claimAfterDeadline(dealId);
    }
}
