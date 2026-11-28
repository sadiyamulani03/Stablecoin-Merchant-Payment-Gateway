// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Test} from "forge-std/Test.sol";
import {TradeEscrow} from "../src/TradeEscrow.sol";
import {MockDDSC} from "../src/MockDDSC.sol";

contract TradeEscrowTest is Test {
    TradeEscrow escrow;
    address exporter = makeAddr("exporter");
    address importer = makeAddr("importer");
    address arbiter = makeAddr("arbiter");
    address tokenOwner = makeAddr("tokenOwner");

    function setUp() public {
        MockDDSC token = new MockDDSC();
        escrow = new TradeEscrow(address(token));
        token.mint(address(escrow), 1000);
    }

    function test_OpenDealReturnsDealId() public {
        bytes32 dealId = escrow.openDeal(importer, 1000, 30 days, 7 days, arbiter);
        assertNotEq(dealId, bytes32(0));
    }

    function test_FundDeal() public {
        bytes32 dealId = escrow.openDeal(importer, 1000, 30 days, 7 days, arbiter);
        escrow.fund(dealId);
        TradeEscrow.Deal memory d = escrow.getDeal(dealId);
        assertEq(uint256(d.amount), 1000);
        assertEq(uint256(d.status), 1);
    }
}
