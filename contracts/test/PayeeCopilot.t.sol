// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {PayeeCopilot} from "../src/PayeeCopilot.sol";
import {MockUSD8} from "../src/mocks/MockUSD8.sol";
import {Signing} from "./Signing.sol";

contract PayeeCopilotTest is Test {
    MockUSD8 token;
    PayeeCopilot copilot;
    address merchant;
    uint256 merchantKey;
    address payer;
    uint256 payerKey;
    address relayer = makeAddr("relayer");

    bytes32 constant PAYMENT = keccak256("pay-1");
    uint256 constant PRICE = 5e6;

    function setUp() public {
        (merchant, merchantKey) = makeAddrAndKey("merchant");
        (payer, payerKey) = makeAddrAndKey("payer");
        token = new MockUSD8();
        copilot = new PayeeCopilot(IERC20(address(token)));
        token.mint(payer, 100e6);
        vm.prank(merchant);
        copilot.register("acme-studio", "Acme Studio Ltd");
    }

    function test_register_normalizesCaseAndLooksUp() public view {
        (address account, string memory handle, string memory name,,,) = copilot.payeeOf("ACME-Studio");
        assertEq(account, merchant);
        assertEq(handle, "acme-studio");
        assertEq(name, "Acme Studio Ltd");
        assertEq(copilot.handleHashOf(merchant), copilot.hashHandle("acme-studio"));
    }

    function test_register_rejectsTakenHandleAndSecondHandle() public {
        address other = makeAddr("other");
        vm.prank(other);
        vm.expectRevert(abi.encodeWithSelector(PayeeCopilot.HandleTaken.selector, "acme-studio"));
        copilot.register("ACME-studio", "Other");

        vm.prank(merchant);
        vm.expectRevert(PayeeCopilot.AlreadyRegistered.selector);
        copilot.register("other-co", "Nope");
    }

    function test_register_rejectsBadHandles() public {
        address other = makeAddr("other");
        vm.startPrank(other);
        vm.expectRevert(PayeeCopilot.HandleInvalid.selector);
        copilot.register("ab", "Too short");
        vm.expectRevert(PayeeCopilot.HandleInvalid.selector);
        copilot.register("-acme", "Leading hyphen");
        vm.expectRevert(PayeeCopilot.HandleInvalid.selector);
        copilot.register("acme-", "Trailing hyphen");
        vm.expectRevert(PayeeCopilot.HandleInvalid.selector);
        copilot.register("acme--studio", "Double hyphen");
        vm.expectRevert(PayeeCopilot.HandleInvalid.selector);
        copilot.register("acme studio", "Space");
        vm.stopPrank();
    }

    function test_pay_movesFundsAndRecordsVerified() public {
        vm.startPrank(payer);
        token.approve(address(copilot), PRICE);
        vm.expectEmit(true, true, true, true, address(copilot));
        emit PayeeCopilot.Paid(PAYMENT, payer, merchant, copilot.hashHandle("acme-studio"), PRICE, true, "INV-104");
        copilot.pay(PAYMENT, "ACME-studio", merchant, PRICE, "INV-104");
        vm.stopPrank();

        assertEq(token.balanceOf(merchant), PRICE);
        assertEq(token.balanceOf(address(copilot)), 0);
        assertTrue(copilot.isPaid(PAYMENT));
        PayeeCopilot.Payment memory p = copilot.paymentOf(PAYMENT);
        assertEq(p.payer, payer);
        assertEq(p.payee, merchant);
        assertEq(p.amount, PRICE);
        assertTrue(p.verified);
        assertEq(p.memoHash, keccak256(bytes("INV-104")));
    }

    function test_pay_revertsOnPayeeMismatch() public {
        vm.startPrank(payer);
        token.approve(address(copilot), PRICE);
        vm.expectRevert(abi.encodeWithSelector(PayeeCopilot.PayeeMismatch.selector, makeAddr("wrong"), merchant));
        copilot.pay(PAYMENT, "acme-studio", makeAddr("wrong"), PRICE, "");
        vm.stopPrank();
        assertFalse(copilot.isPaid(PAYMENT));
        assertEq(token.balanceOf(merchant), 0);
    }

    function test_pay_revertsAfterRevoke() public {
        vm.prank(merchant);
        copilot.revokePayee();
        vm.startPrank(payer);
        token.approve(address(copilot), PRICE);
        vm.expectRevert(abi.encodeWithSelector(PayeeCopilot.PayeeInactive.selector, "acme-studio"));
        copilot.pay(PAYMENT, "acme-studio", merchant, PRICE, "");
        vm.stopPrank();
    }

    function test_pay_revertsOnUnknownHandle() public {
        vm.prank(payer);
        vm.expectRevert(abi.encodeWithSelector(PayeeCopilot.HandleNotFound.selector, "nobody"));
        copilot.pay(PAYMENT, "nobody", makeAddr("nobody"), PRICE, "");
    }

    function test_payUnverified_recordsUnverifiedFlag() public {
        address raw = makeAddr("raw");
        vm.startPrank(payer);
        token.approve(address(copilot), PRICE);
        copilot.payUnverified(PAYMENT, raw, PRICE, "manual");
        vm.stopPrank();
        assertEq(token.balanceOf(raw), PRICE);
        assertFalse(copilot.paymentOf(PAYMENT).verified);
        assertEq(copilot.paymentOf(PAYMENT).handleHash, bytes32(0));
    }

    function test_session_enforcesCapAndExpiryAndRevoke() public {
        vm.prank(payer);
        copilot.setSession(8e6, uint64(1 hours));

        vm.startPrank(payer);
        token.approve(address(copilot), 100e6);
        copilot.pay(keccak256("a"), "acme-studio", merchant, 5e6, "");
        vm.expectRevert(abi.encodeWithSelector(PayeeCopilot.CapExceeded.selector, 3e6, 5e6));
        copilot.pay(keccak256("b"), "acme-studio", merchant, 5e6, "");
        copilot.pay(keccak256("c"), "acme-studio", merchant, 3e6, "");
        vm.stopPrank();
        assertEq(token.balanceOf(merchant), 8e6);

        (bool limited, uint256 remaining, ) = copilot.remainingAllowance(payer);
        assertTrue(limited);
        assertEq(remaining, 0);

        // New session resets spent.
        vm.prank(payer);
        copilot.setSession(10e6, uint64(1 hours));
        vm.startPrank(payer);
        copilot.pay(keccak256("d"), "acme-studio", merchant, 1e6, "");
        copilot.revokeSession();
        vm.expectRevert(PayeeCopilot.SessionInactive.selector);
        copilot.pay(keccak256("e"), "acme-studio", merchant, 1e6, "");
        vm.stopPrank();

        // After expiry, payments revert until a new session is set.
        vm.prank(payer);
        copilot.setSession(10e6, uint64(1 hours));
        vm.warp(block.timestamp + 1 hours);
        vm.startPrank(payer);
        vm.expectRevert(PayeeCopilot.SessionInactive.selector);
        copilot.pay(keccak256("f"), "acme-studio", merchant, 1e6, "");
        vm.stopPrank();
    }

    function test_setSession_rejectsInvalidParams() public {
        vm.startPrank(payer);
        vm.expectRevert(PayeeCopilot.SessionInvalid.selector);
        copilot.setSession(0, uint64(1 hours));
        vm.expectRevert(PayeeCopilot.SessionInvalid.selector);
        copilot.setSession(1e6, uint64(4 minutes));
        vm.expectRevert(PayeeCopilot.SessionInvalid.selector);
        copilot.setSession(1e6, uint64(31 days));
        vm.stopPrank();
    }

    function test_pay_revertsOnSecondPaymentAndZeroAndLongMemo() public {
        vm.startPrank(payer);
        token.approve(address(copilot), 2 * PRICE);
        copilot.pay(PAYMENT, "acme-studio", merchant, PRICE, "");
        vm.expectRevert(abi.encodeWithSelector(PayeeCopilot.AlreadyPaid.selector, PAYMENT));
        copilot.pay(PAYMENT, "acme-studio", merchant, PRICE, "");
        vm.expectRevert(PayeeCopilot.ZeroAmount.selector);
        copilot.pay(keccak256("z"), "acme-studio", merchant, 0, "");
        string memory longMemo = _repeat("x", 141);
        vm.expectRevert(PayeeCopilot.MemoTooLong.selector);
        copilot.pay(keccak256("m"), "acme-studio", merchant, PRICE, longMemo);
        vm.stopPrank();
    }

    function _sign(bytes32 paymentId, uint256 value, uint256 validBefore)
        internal
        view
        returns (uint8 v, bytes32 r, bytes32 s)
    {
        Signing.Auth memory a = Signing.Auth({
            from: payer,
            to: address(copilot),
            value: value,
            validAfter: 0,
            validBefore: validBefore,
            nonce: copilot.authorizationNonce(paymentId)
        });
        return Signing.signReceive(vm, payerKey, token.DOMAIN_SEPARATOR(), a);
    }

    function test_payWithAuthorization_relayerSubmitsConfirmedPay() public {
        uint256 deadline = block.timestamp + 1 hours;
        (uint8 v, bytes32 r, bytes32 s) = _sign(PAYMENT, PRICE, deadline);

        vm.prank(relayer);
        copilot.payWithAuthorization(PAYMENT, "acme-studio", merchant, payer, PRICE, 0, deadline, "gasless", v, r, s);

        assertEq(token.balanceOf(merchant), PRICE);
        assertEq(token.balanceOf(payer), 95e6);
        assertTrue(copilot.paymentOf(PAYMENT).verified);
        assertEq(copilot.paymentOf(PAYMENT).payer, payer);
    }

    function test_payWithAuthorization_signatureBoundToPaymentIdAndAmount() public {
        uint256 deadline = block.timestamp + 1 hours;
        (uint8 v, bytes32 r, bytes32 s) = _sign(PAYMENT, PRICE, deadline);

        vm.prank(relayer);
        vm.expectRevert(MockUSD8.InvalidSignature.selector);
        copilot.payWithAuthorization(keccak256("other"), "acme-studio", merchant, payer, PRICE, 0, deadline, "", v, r, s);

        vm.prank(relayer);
        vm.expectRevert(MockUSD8.InvalidSignature.selector);
        copilot.payWithAuthorization(PAYMENT, "acme-studio", merchant, payer, PRICE + 1, 0, deadline, "", v, r, s);
    }

    function test_rotateAccount_updatesPayeeAndKeepsHandle() public {
        address next = makeAddr("next");
        vm.prank(merchant);
        copilot.rotateAccount(next);
        (address account,,,,,) = copilot.payeeOf("acme-studio");
        assertEq(account, next);
        assertEq(copilot.handleHashOf(merchant), bytes32(0));
        assertEq(copilot.handleHashOf(next), copilot.hashHandle("acme-studio"));

        vm.startPrank(payer);
        token.approve(address(copilot), PRICE);
        vm.expectRevert(abi.encodeWithSelector(PayeeCopilot.PayeeMismatch.selector, merchant, next));
        copilot.pay(PAYMENT, "acme-studio", merchant, PRICE, "");
        copilot.pay(PAYMENT, "acme-studio", next, PRICE, "");
        vm.stopPrank();
        assertEq(token.balanceOf(next), PRICE);
    }

    function test_constructor_rejectsZeroToken() public {
        vm.expectRevert(PayeeCopilot.ZeroAddress.selector);
        new PayeeCopilot(IERC20(address(0)));
    }

    function _repeat(string memory ch, uint256 n) internal pure returns (string memory) {
        bytes memory out = new bytes(n);
        bytes memory src = bytes(ch);
        for (uint256 i; i < n; i++) {
            out[i] = src[0];
        }
        return string(out);
    }
}
