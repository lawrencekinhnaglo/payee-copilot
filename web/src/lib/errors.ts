import { BaseError, ContractFunctionRevertedError, UserRejectedRequestError } from "viem";

/** Turns wallet / RPC / revert errors into one sentence a user can act on. */
export function explain(error: unknown): string {
  if (!(error instanceof Error)) return "Something went wrong. Try again.";
  // MetaMask won't add a network whose RPC URL another saved network already uses.
  const dup = /same RPC endpoint as existing network for chain \w+ \('([^']*)'\)/.exec(fullMessage(error));
  if (dup) return `Your wallet already has a network ("${dup[1]}") using the same RPC address. Edit or remove that network in your wallet, then try again.`;
  if (error instanceof BaseError) {
    if (error.walk((e) => e instanceof UserRejectedRequestError)) return "You cancelled the request in your wallet. Nothing was sent.";
    const revert = error.walk((e) => e instanceof ContractFunctionRevertedError);
    if (revert instanceof ContractFunctionRevertedError) {
      const name = revert.data?.errorName;
      if (name === "AlreadyPaid") return "This payment id is already settled. The assistant will start a new one.";
      if (name === "ZeroAmount") return "The amount must be more than zero.";
      if (name === "HandleTaken") return "That handle is already registered.";
      if (name === "HandleInvalid") return "That handle is not valid. Use 3 to 32 letters, numbers or single hyphens.";
      if (name === "HandleNotFound") return "No payee is registered under that handle.";
      if (name === "AlreadyRegistered") return "This wallet already has a handle. Update it, or revoke it first.";
      if (name === "NotHandleOwner") return "Only the wallet that owns this handle can change it.";
      if (name === "PayeeInactive") return "That payee revoked their handle. Don't send this payment.";
      if (name === "PayeeMismatch") return "The payee address changed since you looked it up. Refresh and confirm again.";
      if (name === "SessionInactive") return "Your spend session has expired or was revoked. Set a new cap to continue.";
      if (name === "CapExceeded") return "This payment is over your remaining session cap. Lower the amount, or set a new cap.";
      if (name === "SessionInvalid") return "A session cap must be more than zero, and last between 5 minutes and 30 days.";
      if (name === "MemoTooLong") return "The memo can be at most 140 characters.";
      if (name === "NameInvalid") return "Enter a display name between 1 and 64 characters.";
      const reason = revert.reason ?? "";
      if (/invalid signature/i.test(reason)) return "The signature doesn't match this order or amount. Sign again.";
      if (/expired/i.test(reason)) return "Your signature expired before it was submitted. Nothing was charged. Sign again.";
      if (/exceeds balance|insufficient/i.test(reason)) return "Not enough tUSD8 in your wallet for this order.";
      if (/allowance/i.test(reason)) return "The approval is lower than the order total. Approve again.";
      if (reason) return reason;
    }
    if (/insufficient funds/i.test(error.message)) return "Not enough tQDAY for gas. Get some from the faucet, or use Gasless mode.";
    return error.shortMessage;
  }
  return error.message;
}

/** Wallet errors often hide the real reason in `cause` or `data.cause`. */
function fullMessage(error: unknown, depth = 0): string {
  if (!error || typeof error !== "object" || depth > 5) return "";
  const e = error as { message?: unknown; details?: unknown; cause?: unknown; data?: { cause?: unknown; message?: unknown } };
  return [e.message, e.details, e.data?.message, fullMessage(e.cause, depth + 1), fullMessage(e.data?.cause, depth + 1)]
    .filter((m) => typeof m === "string" && m)
    .join(" | ");
}
