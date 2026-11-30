// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Script} from "forge-std/Script.sol";
import {console} from "forge-std/console.sol";
import {TradeEscrow} from "../src/TradeEscrow.sol";
import {MockDDSC} from "../src/MockDDSC.sol";

/// @notice Runs the happy path, the dispute path and seeds three extra deals on a testnet.
/// @dev The importer and arbiter are deterministic demo keys. They hold no value beyond the
/// gas and mock tokens this script sends them. Never use them on mainnet.
contract DemoFlow is Script {
    uint256 constant IMPORTER_PK = uint256(keccak256("mizanpay-demo-importer-v1"));
    uint256 constant ARBITER_PK = uint256(keccak256("mizanpay-demo-arbiter-v1"));

    uint96 constant AMOUNT = 100_000; // 1,000.00 mDDSC at 2 decimals
    uint64 constant WINDOW = 7 days;

    TradeEscrow escrow;
    MockDDSC token;
    address exporter;
    address importer;
    address arbiter;

    function run() external {
        uint256 exporterPk = vm.envUint("PRIVATE_KEY");
        exporter = vm.addr(exporterPk);
        importer = vm.addr(IMPORTER_PK);
        arbiter = vm.addr(ARBITER_PK);

        escrow = TradeEscrow(vm.envAddress("ESCROW_ADDRESS"));
        token = MockDDSC(vm.envAddress("TOKEN_ADDRESS"));

        // Give the demo parties gas and test tokens.
        vm.startBroadcast(exporterPk);
        if (importer.balance < 0.3 ether) payable(importer).transfer(0.3 ether);
        if (arbiter.balance < 0.1 ether) payable(arbiter).transfer(0.1 ether);
        token.mint(importer, 20_000_000);
        vm.stopBroadcast();

        vm.startBroadcast(IMPORTER_PK);
        token.approve(address(escrow), type(uint256).max);
        vm.stopBroadcast();

        _happyPath(exporterPk);
        _disputePath(exporterPk);
        _seedDeals(exporterPk);

        console.log("");
        console.log("Demo importer:", importer);
        console.log("Demo arbiter: ", arbiter);
    }

    function _happyPath(uint256 exporterPk) internal {
        uint64 deadline = uint64(block.timestamp + 30 days);
        bytes32 id = escrow.computeDealId(exporter, importer, AMOUNT, deadline, WINDOW, arbiter, keccak256("happy"));

        vm.startBroadcast(exporterPk);
        escrow.openDeal(importer, AMOUNT, deadline, WINDOW, arbiter, keccak256("happy"));
        vm.stopBroadcast();

        vm.startBroadcast(IMPORTER_PK);
        escrow.fund(id);
        vm.stopBroadcast();

        vm.startBroadcast(exporterPk);
        escrow.markShipped(id, keccak256("demo-bill-of-lading"));
        vm.stopBroadcast();

        vm.startBroadcast(IMPORTER_PK);
        escrow.approve(id);
        vm.stopBroadcast();

        console.log("HAPPY deal (settled):", vm.toString(id));
    }

    function _disputePath(uint256 exporterPk) internal {
        uint64 deadline = uint64(block.timestamp + 30 days);
        bytes32 id = escrow.computeDealId(exporter, importer, AMOUNT, deadline, WINDOW, arbiter, keccak256("dispute"));

        vm.startBroadcast(exporterPk);
        escrow.openDeal(importer, AMOUNT, deadline, WINDOW, arbiter, keccak256("dispute"));
        vm.stopBroadcast();

        vm.startBroadcast(IMPORTER_PK);
        escrow.fund(id);
        vm.stopBroadcast();

        vm.startBroadcast(exporterPk);
        escrow.markShipped(id, keccak256("demo-disputed-shipment"));
        vm.stopBroadcast();

        vm.startBroadcast(IMPORTER_PK);
        escrow.dispute(id);
        vm.stopBroadcast();

        vm.startBroadcast(ARBITER_PK);
        // Importer gets 40%, exporter 60% (the fee comes only out of the exporter's 60%).
        escrow.resolve(id, 4_000);
        vm.stopBroadcast();

        console.log("DISPUTE deal (40/60 split):", vm.toString(id));
    }

    function _seedDeals(uint256 exporterPk) internal {
        uint64 deadline = uint64(block.timestamp + 30 days);

        vm.startBroadcast(exporterPk);
        bytes32 unfunded = escrow.openDeal(
            importer, 250_000, deadline, WINDOW, arbiter, keccak256("seed-unfunded")
        );
        bytes32 funded = escrow.openDeal(
            importer, 375_000, deadline, WINDOW, arbiter, keccak256("seed-funded")
        );
        bytes32 shipped = escrow.openDeal(
            importer, 500_000, deadline, WINDOW, arbiter, keccak256("seed-shipped")
        );
        vm.stopBroadcast();

        vm.startBroadcast(IMPORTER_PK);
        escrow.fund(funded);
        escrow.fund(shipped);
        vm.stopBroadcast();

        vm.startBroadcast(exporterPk);
        escrow.markShipped(shipped, keccak256("seed-evidence"));
        vm.stopBroadcast();

        console.log("SEED deal (unfunded):", vm.toString(unfunded));
        console.log("SEED deal (funded):  ", vm.toString(funded));
        console.log("SEED deal (shipped): ", vm.toString(shipped));
    }
}
