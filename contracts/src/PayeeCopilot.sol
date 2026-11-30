// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";

/// @notice EIP-3009 (USDC-style) signed transfers. tUSD8 on Aevum implements this.
interface IERC3009 {
    function receiveWithAuthorization(
        address from,
        address to,
        uint256 value,
        uint256 validAfter,
        uint256 validBefore,
        bytes32 nonce,
        uint8 v,
        bytes32 r,
        bytes32 s
    ) external;
}

/// @title PayeeCopilot
/// @notice Confirmation-of-payee directory plus tUSD8 payments with payer session caps.
/// @dev A payer looks up a human handle (for example "acme-studio"), confirms the bound address,
///      then pays. The contract re-checks the handle at execution time so a swapped payee cannot
///      sneak through between the UI lookup and the transaction. Optional session caps and an
///      instant revoke let a human or an assistant propose payments without giving them an
///      unlimited spend path. Gasless payments reuse tUSD8's EIP-3009 authorizations, same pattern
///      as the Aevum Starter Kit Checkout (MIT, PQA Labs).
contract PayeeCopilot {
    using SafeERC20 for IERC20;

    uint256 public constant MIN_SESSION = 5 minutes;
    uint256 public constant MAX_SESSION = 30 days;
    uint256 public constant MAX_MEMO = 140;
    uint256 public constant MAX_NAME = 64;

    struct Payee {
        address account;
        uint64 registeredAt;
        uint64 updatedAt;
        bool active;
        string handle;
        string displayName;
    }

    struct Session {
        uint256 cap;
        uint256 spent;
        uint64 expiresAt;
        uint64 startedAt;
    }

    struct Payment {
        address payer;
        address payee;
        bytes32 handleHash;
        uint256 amount;
        uint64 paidAt;
        bool verified;
        bytes32 memoHash;
    }

    IERC20 public immutable token;

    mapping(bytes32 handleHash => Payee) private _payees;
    mapping(address account => bytes32 handleHash) public handleHashOf;
    mapping(address payer => Session) private _sessions;
    mapping(bytes32 paymentId => Payment) private _payments;

    event PayeeRegistered(
        bytes32 indexed handleHash, address indexed account, string handle, string displayName
    );
    event PayeeUpdated(bytes32 indexed handleHash, address indexed account, string displayName);
    event PayeeRotated(bytes32 indexed handleHash, address indexed previous, address indexed current);
    event PayeeRevoked(bytes32 indexed handleHash, address indexed account);
    event SessionSet(address indexed payer, uint256 cap, uint64 expiresAt);
    event SessionRevoked(address indexed payer, uint256 spent);
    event Paid(
        bytes32 indexed paymentId,
        address indexed payer,
        address indexed payee,
        bytes32 handleHash,
        uint256 amount,
        bool verified,
        string memo
    );

    error ZeroAmount();
    error ZeroAddress();
    error AlreadyPaid(bytes32 paymentId);
    error HandleTaken(string handle);
    error HandleInvalid();
    error HandleNotFound(string handle);
    error AlreadyRegistered();
    error NotHandleOwner();
    error PayeeInactive(string handle);
    error PayeeMismatch(address expected, address actual);
    error SessionInactive();
    error CapExceeded(uint256 remaining, uint256 amount);
    error SessionInvalid();
    error MemoTooLong();
    error NameInvalid();

    constructor(IERC20 token_) {
        if (address(token_) == address(0)) revert ZeroAddress();
        token = token_;
    }

    // ---------- Confirmation of Payee directory ----------

    /// @notice Register a unique handle bound to `msg.sender`. Handles are case-insensitive.
    function register(string calldata handle, string calldata displayName) external {
        if (handleHashOf[msg.sender] != bytes32(0)) revert AlreadyRegistered();
        string memory normalized = _normalizeHandle(handle);
        bytes32 hash = keccak256(bytes(normalized));
        if (_payees[hash].account != address(0)) revert HandleTaken(normalized);
        _assertName(displayName);

        _payees[hash] = Payee({
            account: msg.sender,
            registeredAt: uint64(block.timestamp),
            updatedAt: uint64(block.timestamp),
            active: true,
            handle: normalized,
            displayName: displayName
        });
        handleHashOf[msg.sender] = hash;
        emit PayeeRegistered(hash, msg.sender, normalized, displayName);
    }

    function updateDisplayName(string calldata displayName) external {
        Payee storage p = _ownedPayee(msg.sender);
        _assertName(displayName);
        p.displayName = displayName;
        p.updatedAt = uint64(block.timestamp);
        emit PayeeUpdated(handleHashOf[msg.sender], msg.sender, displayName);
    }

    /// @notice Move the caller's handle to a new address that does not already have one.
    function rotateAccount(address newAccount) external {
        if (newAccount == address(0)) revert ZeroAddress();
        if (newAccount == msg.sender) revert HandleInvalid();
        if (handleHashOf[newAccount] != bytes32(0)) revert AlreadyRegistered();
        bytes32 hash = handleHashOf[msg.sender];
        Payee storage p = _ownedPayee(msg.sender);
        p.account = newAccount;
        p.updatedAt = uint64(block.timestamp);
        handleHashOf[msg.sender] = bytes32(0);
        handleHashOf[newAccount] = hash;
        emit PayeeRotated(hash, msg.sender, newAccount);
    }

    function revokePayee() external {
        bytes32 hash = handleHashOf[msg.sender];
        Payee storage p = _ownedPayee(msg.sender);
        p.active = false;
        p.updatedAt = uint64(block.timestamp);
        handleHashOf[msg.sender] = bytes32(0);
        emit PayeeRevoked(hash, msg.sender);
    }

    function payeeOf(string calldata handle)
        external
        view
        returns (
            address account,
            string memory canonical,
            string memory displayName,
            uint64 registeredAt,
            uint64 updatedAt,
            bool active
        )
    {
        Payee storage p = _payees[keccak256(bytes(_normalizeHandle(handle)))];
        return (p.account, p.handle, p.displayName, p.registeredAt, p.updatedAt, p.active);
    }

    function payeeByHash(bytes32 handleHash) external view returns (Payee memory) {
        return _payees[handleHash];
    }

    function hashHandle(string calldata handle) external pure returns (bytes32) {
        return keccak256(bytes(_normalizeHandle(handle)));
    }

    // ---------- Spend session (cap + expiry + instant revoke) ----------

    /// @notice Start or replace a spend session. `spent` resets to zero. Duration is 5 minutes to 30 days.
    function setSession(uint256 cap, uint64 duration) external {
        if (cap == 0 || duration < MIN_SESSION || duration > MAX_SESSION) revert SessionInvalid();
        uint64 expiresAt = uint64(block.timestamp) + duration;
        _sessions[msg.sender] =
            Session({cap: cap, spent: 0, expiresAt: expiresAt, startedAt: uint64(block.timestamp)});
        emit SessionSet(msg.sender, cap, expiresAt);
    }

    /// @notice Immediately end the caller's session. Further payments revert until a new session is set.
    ///         If the payer never set a session, this is a no-op besides the event.
    function revokeSession() external {
        Session storage s = _sessions[msg.sender];
        uint256 spent = s.spent;
        if (s.expiresAt != 0 || s.cap != 0) {
            s.expiresAt = 1; // in the past, and distinct from "never configured"
            s.cap = 0;
        }
        emit SessionRevoked(msg.sender, spent);
    }

    function sessionOf(address payer) external view returns (Session memory) {
        return _sessions[payer];
    }

    /// @notice `(limited, remaining, expiresAt)`. `limited == false` means no session is configured
    ///         and payments are allowed without an on-chain cap (the UI should still warn).
    function remainingAllowance(address payer)
        external
        view
        returns (bool limited, uint256 remaining, uint64 expiresAt)
    {
        Session memory s = _sessions[payer];
        if (s.expiresAt == 0 && s.cap == 0) return (false, 0, 0);
        if (block.timestamp >= s.expiresAt || s.cap == 0) return (true, 0, s.expiresAt);
        remaining = s.cap > s.spent ? s.cap - s.spent : 0;
        return (true, remaining, s.expiresAt);
    }

    // ---------- Payments ----------

    /// @notice Pay `amount` of tUSD8 to the address currently bound to `handle`.
    ///         `expectedPayee` must match that address (front-run / handle-swap protection).
    function pay(
        bytes32 paymentId,
        string calldata handle,
        address expectedPayee,
        uint256 amount,
        string calldata memo
    ) external {
        address payee = _resolvePayee(handle, expectedPayee);
        _record(paymentId, msg.sender, payee, keccak256(bytes(_normalizeHandle(handle))), amount, true, memo);
        token.safeTransferFrom(msg.sender, payee, amount);
    }

    /// @notice Pay a raw address that is not confirmed on the directory. The distinct function
    ///         name is the on-chain "I accept this is unverified" acknowledgement.
    function payUnverified(bytes32 paymentId, address payee, uint256 amount, string calldata memo) external {
        if (payee == address(0)) revert ZeroAddress();
        _record(paymentId, msg.sender, payee, bytes32(0), amount, false, memo);
        token.safeTransferFrom(msg.sender, payee, amount);
    }

    /// @notice Gasless confirmed payment. The payer signs an EIP-3009 authorization; a relayer
    ///         (or anyone) submits it and pays gas. The signed nonce is bound to `paymentId`.
    function payWithAuthorization(
        bytes32 paymentId,
        string calldata handle,
        address expectedPayee,
        address from,
        uint256 amount,
        uint256 validAfter,
        uint256 validBefore,
        string calldata memo,
        uint8 v,
        bytes32 r,
        bytes32 s
    ) external {
        address payee = _resolvePayee(handle, expectedPayee);
        _record(paymentId, from, payee, keccak256(bytes(_normalizeHandle(handle))), amount, true, memo);
        _pullAuthorized(from, amount, validAfter, validBefore, paymentId, v, r, s);
        token.safeTransfer(payee, amount);
    }

    function payUnverifiedWithAuthorization(
        bytes32 paymentId,
        address payee,
        address from,
        uint256 amount,
        uint256 validAfter,
        uint256 validBefore,
        string calldata memo,
        uint8 v,
        bytes32 r,
        bytes32 s
    ) external {
        if (payee == address(0)) revert ZeroAddress();
        _record(paymentId, from, payee, bytes32(0), amount, false, memo);
        _pullAuthorized(from, amount, validAfter, validBefore, paymentId, v, r, s);
        token.safeTransfer(payee, amount);
    }

    /// @notice The EIP-3009 nonce a payer must sign to settle `paymentId` through this contract.
    function authorizationNonce(bytes32 paymentId) public view returns (bytes32) {
        return keccak256(abi.encode(address(this), paymentId));
    }

    function paymentOf(bytes32 paymentId) external view returns (Payment memory) {
        return _payments[paymentId];
    }

    function isPaid(bytes32 paymentId) external view returns (bool) {
        return _payments[paymentId].payer != address(0);
    }

    // ---------- internals ----------

    function _pullAuthorized(
        address from,
        uint256 amount,
        uint256 validAfter,
        uint256 validBefore,
        bytes32 paymentId,
        uint8 v,
        bytes32 r,
        bytes32 s
    ) private {
        IERC3009(address(token)).receiveWithAuthorization(
            from, address(this), amount, validAfter, validBefore, authorizationNonce(paymentId), v, r, s
        );
    }

    function _resolvePayee(string calldata handle, address expectedPayee) private view returns (address) {
        if (expectedPayee == address(0)) revert ZeroAddress();
        string memory normalized = _normalizeHandle(handle);
        Payee storage p = _payees[keccak256(bytes(normalized))];
        if (p.account == address(0)) revert HandleNotFound(normalized);
        if (!p.active) revert PayeeInactive(normalized);
        if (p.account != expectedPayee) revert PayeeMismatch(expectedPayee, p.account);
        return p.account;
    }

    function _record(
        bytes32 paymentId,
        address payer,
        address payee,
        bytes32 handleHash_,
        uint256 amount,
        bool verified,
        string calldata memo
    ) private {
        if (amount == 0) revert ZeroAmount();
        if (bytes(memo).length > MAX_MEMO) revert MemoTooLong();
        if (_payments[paymentId].payer != address(0)) revert AlreadyPaid(paymentId);
        _consumeSession(payer, amount);
        _payments[paymentId] = Payment({
            payer: payer,
            payee: payee,
            handleHash: handleHash_,
            amount: amount,
            paidAt: uint64(block.timestamp),
            verified: verified,
            memoHash: keccak256(bytes(memo))
        });
        emit Paid(paymentId, payer, payee, handleHash_, amount, verified, memo);
    }

    function _consumeSession(address payer, uint256 amount) private {
        Session storage s = _sessions[payer];
        // Never configured: allow, and let the UI warn. Configured (including revoked/expired): enforce.
        if (s.expiresAt == 0 && s.cap == 0) return;
        if (block.timestamp >= s.expiresAt || s.cap == 0) revert SessionInactive();
        uint256 remaining = s.cap - s.spent;
        if (amount > remaining) revert CapExceeded(remaining, amount);
        s.spent += amount;
    }

    function _ownedPayee(address owner) private view returns (Payee storage p) {
        bytes32 hash = handleHashOf[owner];
        p = _payees[hash];
        if (hash == bytes32(0) || p.account != owner || !p.active) revert NotHandleOwner();
    }

    function _assertName(string calldata displayName) private pure {
        bytes memory b = bytes(displayName);
        if (b.length == 0 || b.length > MAX_NAME) revert NameInvalid();
        bool any;
        for (uint256 i; i < b.length; i++) {
            if (b[i] != 0x20) {
                any = true;
                break;
            }
        }
        if (!any) revert NameInvalid();
    }

    /// @dev Lowercase a-z / 0-9 / hyphen, 3–32 chars, no leading, trailing or doubled hyphen.
    function _normalizeHandle(string memory handle) internal pure returns (string memory) {
        bytes memory b = bytes(handle);
        uint256 len = b.length;
        if (len < 3 || len > 32) revert HandleInvalid();
        for (uint256 i; i < len; i++) {
            bytes1 c = b[i];
            if (c >= "A" && c <= "Z") {
                c = bytes1(uint8(c) + 32);
                b[i] = c;
            }
            bool ok = (c >= "a" && c <= "z") || (c >= "0" && c <= "9") || c == "-";
            if (!ok) revert HandleInvalid();
            if (c == "-" && (i == 0 || i == len - 1 || b[i - 1] == "-")) revert HandleInvalid();
        }
        return string(b);
    }
}
