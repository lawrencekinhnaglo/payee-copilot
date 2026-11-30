// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Script, console} from "forge-std/Script.sol";
import {PayeeCopilot} from "../src/PayeeCopilot.sol";

/// @notice Registers three demo payees. For `make anvil` / `make fork` only (uses --unlocked).
///         COPILOT=<address> is required. The seed accounts are documented in the README.
contract Seed is Script {
    address constant ACME = 0x1111111111111111111111111111111111111111;
    address constant ALICE = 0x2222222222222222222222222222222222222222;
    address constant RENT = 0x3333333333333333333333333333333333333333;

    function run() external {
        PayeeCopilot copilot = PayeeCopilot(vm.envAddress("COPILOT"));
        _reg(copilot, ACME, "acme-studio", "Acme Studio Ltd");
        _reg(copilot, ALICE, "alice-design", "Alice Chen Design");
        _reg(copilot, RENT, "hk-landlord", "HK Landlord Co");
        console.log("PayeeCopilot", address(copilot));
        console.log("acme-studio ", ACME);
        console.log("alice-design", ALICE);
        console.log("hk-landlord ", RENT);
    }

    function _reg(PayeeCopilot copilot, address who, string memory handle, string memory name) internal {
        vm.startBroadcast(who);
        copilot.register(handle, name);
        vm.stopBroadcast();
    }
}
