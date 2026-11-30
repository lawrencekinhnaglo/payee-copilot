import { parseAbi, type Address } from "viem";

/** tUSD8 on Aevum testnet: a USDC-style token (FiatTokenV2) with 6 decimals, EIP-2612 and EIP-3009. */
export const TUSD8_ADDRESS: Address = "0x456569838f1d43009A91ebA4263147Afd7233483";
export const TUSD8_DECIMALS = 6;

/** EIP-712 domain of tUSD8. MockUSD8 (local) uses the same name and version. */
export function tusd8Domain(chainId: number, verifyingContract: Address) {
  return { name: "tUSD8", version: "2", chainId, verifyingContract } as const;
}

export const erc20Abi = parseAbi([
  "function name() view returns (string)",
  "function symbol() view returns (string)",
  "function decimals() view returns (uint8)",
  "function balanceOf(address) view returns (uint256)",
  "function allowance(address owner, address spender) view returns (uint256)",
  "function approve(address spender, uint256 amount) returns (bool)",
  "function transfer(address to, uint256 amount) returns (bool)",
  "event Transfer(address indexed from, address indexed to, uint256 value)",
]);

export const eip3009Abi = parseAbi([
  "function authorizationState(address authorizer, bytes32 nonce) view returns (bool)",
  "function transferWithAuthorization(address from, address to, uint256 value, uint256 validAfter, uint256 validBefore, bytes32 nonce, uint8 v, bytes32 r, bytes32 s)",
  "function receiveWithAuthorization(address from, address to, uint256 value, uint256 validAfter, uint256 validBefore, bytes32 nonce, uint8 v, bytes32 r, bytes32 s)",
]);

/** ABI of contracts/src/Checkout.sol. */
export const checkoutAbi = parseAbi([
  "function token() view returns (address)",
  "function merchant() view returns (address)",
  "function pay(bytes32 orderId, uint256 amount)",
  "function payWithAuthorization(bytes32 orderId, address from, uint256 amount, uint256 validAfter, uint256 validBefore, uint8 v, bytes32 r, bytes32 s)",
  "function authorizationNonce(bytes32 orderId) view returns (bytes32)",
  "function isPaid(bytes32 orderId) view returns (bool)",
  "function paymentOf(bytes32 orderId) view returns ((address payer, uint64 paidAt, uint256 amount))",
  "event Paid(bytes32 indexed orderId, address indexed payer, uint256 amount)",
  "error AlreadyPaid(bytes32 orderId)",
  "error ZeroAmount()",
  "error ZeroAddress()",
]);

/** ABI of contracts/src/PayeeCopilot.sol. */
export const payeeCopilotAbi = parseAbi([
  "function token() view returns (address)",
  "function MIN_SESSION() view returns (uint256)",
  "function MAX_SESSION() view returns (uint256)",
  "function register(string handle, string displayName)",
  "function updateDisplayName(string displayName)",
  "function rotateAccount(address newAccount)",
  "function revokePayee()",
  "function payeeOf(string handle) view returns (address account, string canonical, string displayName, uint64 registeredAt, uint64 updatedAt, bool active)",
  "function payeeByHash(bytes32 handleHash) view returns ((address account, uint64 registeredAt, uint64 updatedAt, bool active, string handle, string displayName))",
  "function hashHandle(string handle) pure returns (bytes32)",
  "function handleHashOf(address account) view returns (bytes32)",
  "function setSession(uint256 cap, uint64 duration)",
  "function revokeSession()",
  "function sessionOf(address payer) view returns ((uint256 cap, uint256 spent, uint64 expiresAt, uint64 startedAt))",
  "function remainingAllowance(address payer) view returns (bool limited, uint256 remaining, uint64 expiresAt)",
  "function pay(bytes32 paymentId, string handle, address expectedPayee, uint256 amount, string memo)",
  "function payUnverified(bytes32 paymentId, address payee, uint256 amount, string memo)",
  "function payWithAuthorization(bytes32 paymentId, string handle, address expectedPayee, address from, uint256 amount, uint256 validAfter, uint256 validBefore, string memo, uint8 v, bytes32 r, bytes32 s)",
  "function payUnverifiedWithAuthorization(bytes32 paymentId, address payee, address from, uint256 amount, uint256 validAfter, uint256 validBefore, string memo, uint8 v, bytes32 r, bytes32 s)",
  "function authorizationNonce(bytes32 paymentId) view returns (bytes32)",
  "function paymentOf(bytes32 paymentId) view returns ((address payer, address payee, bytes32 handleHash, uint256 amount, uint64 paidAt, bool verified, bytes32 memoHash))",
  "function isPaid(bytes32 paymentId) view returns (bool)",
  "event PayeeRegistered(bytes32 indexed handleHash, address indexed account, string handle, string displayName)",
  "event PayeeUpdated(bytes32 indexed handleHash, address indexed account, string displayName)",
  "event PayeeRotated(bytes32 indexed handleHash, address indexed previous, address indexed current)",
  "event PayeeRevoked(bytes32 indexed handleHash, address indexed account)",
  "event SessionSet(address indexed payer, uint256 cap, uint64 expiresAt)",
  "event SessionRevoked(address indexed payer, uint256 spent)",
  "event Paid(bytes32 indexed paymentId, address indexed payer, address indexed payee, bytes32 handleHash, uint256 amount, bool verified, string memo)",
  "error ZeroAmount()",
  "error ZeroAddress()",
  "error AlreadyPaid(bytes32 paymentId)",
  "error HandleTaken(string handle)",
  "error HandleInvalid()",
  "error HandleNotFound(string handle)",
  "error AlreadyRegistered()",
  "error NotHandleOwner()",
  "error PayeeInactive(string handle)",
  "error PayeeMismatch(address expected, address actual)",
  "error SessionInactive()",
  "error CapExceeded(uint256 remaining, uint256 amount)",
  "error SessionInvalid()",
  "error MemoTooLong()",
  "error NameInvalid()",
]);

/** Demo payees registered by `make seed-local` / `make seed-fork`. Not present on Aevum until you seed or register them. */
export const DEMO_PAYEES = [
  { handle: "acme-studio", displayName: "Acme Studio Ltd", account: "0x1111111111111111111111111111111111111111" as Address },
  { handle: "alice-design", displayName: "Alice Chen Design", account: "0x2222222222222222222222222222222222222222" as Address },
  { handle: "hk-landlord", displayName: "HK Landlord Co", account: "0x3333333333333333333333333333333333333333" as Address },
] as const;
