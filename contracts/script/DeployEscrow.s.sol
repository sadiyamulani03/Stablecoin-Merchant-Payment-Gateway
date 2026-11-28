// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Script} from "forge-std/Script.sol";
import {console} from "forge-std/console.sol";
import {TradeEscrow} from "../src/TradeEscrow.sol";

contract DeployEscrow is Script {
    function run() public {
        uint256 deployerPrivateKey = vm.envUint("PRIVATE_KEY");
        address tokenAddress = vm.envAddress("TOKEN_ADDRESS");
        vm.startBroadcast(deployerPrivateKey);
        TradeEscrow escrow = new TradeEscrow(tokenAddress);
        vm.stopBroadcast();
        console.log("TradeEscrow deployed at:", address(escrow));
    }
}
