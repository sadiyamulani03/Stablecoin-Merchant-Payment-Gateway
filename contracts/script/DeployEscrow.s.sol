// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Script} from "forge-std/Script.sol";
import {console} from "forge-std/console.sol";
import {TradeEscrow} from "../src/TradeEscrow.sol";
import {MockDDSC} from "../src/MockDDSC.sol";

/// @notice Deploys the demo token (unless TOKEN_ADDRESS is given) and TradeEscrow.
/// @dev Chain-agnostic: the target chain comes from --rpc-url/--chain-id, never from source.
contract DeployEscrow is Script {
    function run() public {
        uint256 deployerPrivateKey = vm.envUint("PRIVATE_KEY");
        address tokenAddress = vm.envOr("TOKEN_ADDRESS", address(0));
        address treasury = vm.envOr("TREASURY_ADDRESS", vm.addr(deployerPrivateKey));
        uint16 feeBps = uint16(vm.envOr("FEE_BPS", uint256(100)));

        vm.startBroadcast(deployerPrivateKey);

        if (tokenAddress == address(0)) {
            MockDDSC mock = new MockDDSC();
            tokenAddress = address(mock);
            console.log("MockDDSC deployed at:", tokenAddress);
        }

        TradeEscrow escrow = new TradeEscrow(tokenAddress, treasury, feeBps);
        vm.stopBroadcast();

        console.log("TradeEscrow deployed at:", address(escrow));
        console.log("Token:", tokenAddress);
        console.log("Treasury:", treasury);
        console.log("Fee bps:", feeBps);
        console.log("Chain id:", block.chainid);
    }
}
