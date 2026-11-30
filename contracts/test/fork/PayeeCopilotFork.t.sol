// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {PayeeCopilot} from "../../src/PayeeCopilot.sol";
import {Signing} from "../Signing.sol";

interface ITUSD8 is IERC20 {
    function DOMAIN_SEPARATOR() external view returns (bytes32);
    function authorizationState(address, bytes32) external view returns (bool);
}

/// @notice Runs PayeeCopilot against the REAL tUSD8 on a local fork of Aevum testnet.
contract PayeeCopilotForkTest is Test {
    ITUSD8 constant TUSD8 = ITUSD8(0x456569838f1d43009A91ebA4263147Afd7233483);

    function test_realTusd8_confirmedPayAndAuthorization() public {
        assertEq(block.chainid, 44005, "run with --fork-url aevum");

        (address merchant,) = makeAddrAndKey("merchant");
        (address payer, uint256 key) = makeAddrAndKey("payer");
        PayeeCopilot copilot = new PayeeCopilot(TUSD8);
        deal(address(TUSD8), payer, 10e6);

        vm.prank(merchant);
        copilot.register("acme-studio", "Acme Studio Ltd");

        vm.startPrank(payer);
        TUSD8.approve(address(copilot), 3e6);
        copilot.pay(keccak256("fork-pay"), "acme-studio", merchant, 3e6, "invoice");
        vm.stopPrank();
        assertEq(TUSD8.balanceOf(merchant), 3e6);

        bytes32 paymentId = keccak256("fork-gasless");
        uint256 deadline = block.timestamp + 1 hours;
        Signing.Auth memory a = Signing.Auth({
            from: payer,
            to: address(copilot),
            value: 2e6,
            validAfter: 0,
            validBefore: deadline,
            nonce: copilot.authorizationNonce(paymentId)
        });
        (uint8 v, bytes32 r, bytes32 s) = Signing.signReceive(vm, key, TUSD8.DOMAIN_SEPARATOR(), a);

        vm.prank(makeAddr("relayer"));
        copilot.payWithAuthorization(
            paymentId, "acme-studio", merchant, payer, 2e6, 0, deadline, "gasless", v, r, s
        );

        assertEq(TUSD8.balanceOf(merchant), 5e6);
        assertEq(TUSD8.balanceOf(payer), 5e6);
        assertTrue(TUSD8.authorizationState(payer, copilot.authorizationNonce(paymentId)));
        assertTrue(copilot.paymentOf(paymentId).verified);
    }
}
