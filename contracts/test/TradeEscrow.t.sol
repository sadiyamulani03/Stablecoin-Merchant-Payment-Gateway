// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Test} from "forge-std/Test.sol";
import {TradeEscrow} from "../src/TradeEscrow.sol";

contract TradeEscrowTest is Test {
    TradeEscrow escrow;
    address exporter = makeAddr("exporter");
    address importer = makeAddr("importer");
    address arbiter = makeAddr("arbiter");
    address tokenOwner = makeAddr("tokenOwner");

    function setUp() public {
        vm.startBroadcast(exporter);
        escrow = new TradeEscrow(makeAddr("token"));
        vm.stopBroadcast();
        vm.prank(tokenOwner);
        escrow.transferOwnership(exporter);
    }

    function test_OpenDealReturnsDealId() public {
        bytes32 dealId = escrow.openDeal(importer, 1000, 30 days, 7 days, arbiter);
        assertNotEq(dealId, bytes32(0));
    }

    function test_FundDeal() public {
        bytes32 dealId = escrow.openDeal(importer, 1000, 30 days, 7 days, arbiter);
        vm.deal(importer, 1000);
        escrow.fund(dealId);
        (,, uint96 amount,, uint8 status,) = escrow.getDeal(dealId);
        assertEq(uint256(amount), 1000);
        assertEq(uint256(status), 2);
    }
}
