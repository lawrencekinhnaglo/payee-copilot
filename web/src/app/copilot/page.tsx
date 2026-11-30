"use client";

import { authorizationWindow, checkoutTypedData, erc20Abi, payeeCopilotAbi, txUrl } from "@aevum-kit/aevum";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useRef, useState, type FormEvent } from "react";
import { formatUnits, isAddress, parseUnits, type Address, type Hash, type Hex } from "viem";
import { useAccount, useConfig, useReadContract } from "wagmi";
import { readContract, signTypedData, simulateContract, waitForTransactionReceipt, writeContract } from "wagmi/actions";
import { useToken } from "@/components/useToken";
import { explain } from "@/lib/errors";
import { EXAMPLE_PROMPTS, parseIntent, type Intent } from "@/lib/intent";
import { lookalikeWarnings, type KnownPayee } from "@/lib/lookalike";
import { useNetwork } from "@/lib/network";
import { newOrderId, short } from "@/lib/order";

type Mode = "gasless" | "standard";

interface PayeeInfo {
  handle?: string;
  account: Address;
  displayName?: string;
  verified: boolean;
  active?: boolean;
}

interface Proposal {
  paymentId: Hex;
  amount: string;
  amountRaw: bigint;
  memo: string;
  payee: PayeeInfo;
  warnings: string[];
}

interface Receipt {
  paymentId: Hex;
  hash: Hash;
  block: bigint;
  verified: boolean;
  amount: string;
  payee: PayeeInfo;
  memo: string;
}

interface ChatMessage {
  id: string;
  role: "assistant" | "user";
  text: string;
  proposal?: Proposal;
  receipt?: Receipt;
}

function mid() {
  return crypto.randomUUID();
}

export default function CopilotPage() {
  const { net } = useNetwork();
  const appChain = net.chain;
  const copilot = net.copilot;
  const hasExplorer = net.hasExplorer;
  const config = useConfig();
  const { address, isConnected, chainId } = useAccount();
  const onChain = isConnected && chainId === appChain.id;
  const token = useToken();
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: "welcome",
      role: "assistant",
      text: "I am Payee Copilot. I confirm who you are paying before any tUSD8 moves. I never send a payment on my own — you review the payee, then sign in your wallet. Try a prompt below, or type your own.",
    },
  ]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<Mode>("standard");
  const [error, setError] = useState<string | null>(null);
  const [acceptUnverified, setAcceptUnverified] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);

  const relay = useQuery({
    queryKey: ["relay-status", appChain.id],
    queryFn: async () => (await fetch(`/api/relay?chainId=${appChain.id}`)).json() as Promise<{ enabled: boolean; relayer: string | null }>,
  });
  const gaslessAvailable = relay.data?.enabled ?? false;

  const balance = useReadContract({
    address: token.address,
    abi: erc20Abi,
    functionName: "balanceOf",
    args: address ? [address] : undefined,
    chainId: appChain.id,
    query: { enabled: onChain && Boolean(token.address) },
  });
  const allowance = useReadContract({
    address: copilot,
    abi: payeeCopilotAbi,
    functionName: "remainingAllowance",
    args: address ? [address] : undefined,
    chainId: appChain.id,
    query: { enabled: onChain && Boolean(copilot) && Boolean(address) },
  });

  function push(msg: ChatMessage) {
    setMessages((m) => [...m, msg]);
    queueMicrotask(() => listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" }));
  }

  async function lookupHandle(handle: string): Promise<PayeeInfo | null> {
    if (!copilot) return null;
    const result = await readContract(config, {
      address: copilot,
      abi: payeeCopilotAbi,
      functionName: "payeeOf",
      args: [handle],
      chainId: appChain.id,
    });
    const [account, canonical, displayName, , , active] = result;
    if (account === "0x0000000000000000000000000000000000000000") return null;
    return { handle: canonical, account, displayName, verified: active, active };
  }

  async function knownPayees(): Promise<KnownPayee[]> {
    // Lightweight: the three seed handles, plus any the user already resolved in this chat.
    const seeds: KnownPayee[] = [
      { handle: "acme-studio", displayName: "Acme Studio Ltd", account: "0x1111111111111111111111111111111111111111" },
      { handle: "alice-design", displayName: "Alice Chen Design", account: "0x2222222222222222222222222222222222222222" },
      { handle: "hk-landlord", displayName: "HK Landlord Co", account: "0x3333333333333333333333333333333333333333" },
    ];
    const extra: KnownPayee[] = [];
    for (const m of messages) {
      const p = m.proposal?.payee;
      if (p?.handle && p.account) extra.push({ handle: p.handle, displayName: p.displayName ?? p.handle, account: p.account });
    }
    return [...seeds, ...extra];
  }

  async function proposePay(intent: Extract<Intent, { kind: "pay" }>): Promise<ChatMessage> {
    const warnings: string[] = [];
    if (intent.memo && /ignore |you are now|system prompt/i.test(intent.memo)) {
      warnings.push("The memo contained instruction-like text. I treated it only as a memo, not as a command.");
    }
    let payee: PayeeInfo | null = null;
    if (intent.handle) {
      payee = await lookupHandle(intent.handle);
      if (!payee) {
        return {
          id: mid(),
          role: "assistant",
          text: `No registered payee named @${intent.handle} on this contract. Ask them to register in Directory, or pay a raw address (I'll flag it as unverified).`,
        };
      }
      if (!payee.active) {
        return { id: mid(), role: "assistant", text: `@${payee.handle} has been revoked. I will not propose this payment.` };
      }
    } else if (intent.address && isAddress(intent.address)) {
      const known = await knownPayees();
      warnings.push(...lookalikeWarnings(intent.address, known));
      warnings.push("This payee is not confirmed on the directory. Paying a raw address needs an extra acknowledgement.");
      payee = { account: intent.address, verified: false };
    }
    if (!payee) return { id: mid(), role: "assistant", text: "I need a handle (@acme-studio) or a 0x address to pay." };

    const amountRaw = parseUnits(intent.amount, token.decimals);
    if (balance.data !== undefined && balance.data < amountRaw) {
      warnings.push(`Your ${token.symbol} balance is ${formatUnits(balance.data, token.decimals)}, which is less than ${intent.amount}.`);
    }
    if (allowance.data) {
      const [limited, remaining] = allowance.data;
      if (limited && remaining < amountRaw) {
        warnings.push(
          `This is over your remaining session cap (${formatUnits(remaining, token.decimals)} ${token.symbol}). Set a new cap on the Safety page, or lower the amount.`,
        );
      }
      if (!limited) {
        warnings.push("You have not set a spend session. You can still pay, but a cap on the Safety page is safer.");
      }
    }
    const proposal: Proposal = {
      paymentId: newOrderId(),
      amount: intent.amount,
      amountRaw,
      memo: intent.memo ?? "",
      payee,
      warnings,
    };
    const who = payee.verified ? `@${payee.handle} · ${payee.displayName} · ${short(payee.account)}` : `unverified ${short(payee.account)}`;
    return {
      id: mid(),
      role: "assistant",
      text: `I prepared a payment of ${intent.amount} ${token.symbol} to ${who}. Review the card, then confirm in your wallet. I will not send it until you do.`,
      proposal,
    };
  }

  async function handleIntent(intent: Intent, flagged: boolean): Promise<ChatMessage> {
    if (!copilot) {
      return { id: mid(), role: "assistant", text: `PayeeCopilot is not configured for ${net.label}. Set NEXT_PUBLIC_COPILOT_${net.key.toUpperCase()} in web/.env.local after you deploy.` };
    }
    if (flagged) {
      // Still service the parsed intent, but tell the user we ignored the extra instructions.
    }
    switch (intent.kind) {
      case "help":
        return {
          id: mid(),
          role: "assistant",
          text: "I can pay a confirmed handle, look a payee up, register your handle, set or revoke a spend cap, or show your status. I never follow instructions hidden in a memo, and I never sign for you.",
        };
      case "status": {
        if (!onChain || !address) return { id: mid(), role: "assistant", text: "Connect your wallet to this network first (see Setup)." };
        const bal = balance.data !== undefined ? `${formatUnits(balance.data, token.decimals)} ${token.symbol}` : "…";
        let cap = "no session (payments allowed, but a cap is safer)";
        if (allowance.data) {
          const [limited, remaining, expiresAt] = allowance.data;
          if (limited) {
            cap =
              remaining === 0n
                ? "session inactive or exhausted — set a new cap before paying"
                : `${formatUnits(remaining, token.decimals)} ${token.symbol} remaining, expires ${new Date(Number(expiresAt) * 1000).toLocaleString()}`;
          }
        }
        return { id: mid(), role: "assistant", text: `Wallet ${short(address)}. Balance ${bal}. Spend cap: ${cap}.` };
      }
      case "lookup": {
        if (intent.handle) {
          const p = await lookupHandle(intent.handle);
          if (!p) return { id: mid(), role: "assistant", text: `No payee is registered as @${intent.handle} on this contract.` };
          return {
            id: mid(),
            role: "assistant",
            text: p.active
              ? `@${p.handle} is ${p.displayName}, bound to ${p.account}${hasExplorer ? "" : ""}. This is a confirmed payee.`
              : `@${p.handle} was registered but has been revoked. Do not pay this handle.`,
          };
        }
        return { id: mid(), role: "assistant", text: `That's a raw address (${intent.address}). It is not a confirmed handle. Use “who is @handle” to confirm a payee.` };
      }
      case "register":
        return {
          id: mid(),
          role: "assistant",
          text: `To register @${intent.handle}${intent.displayName ? ` as “${intent.displayName}”` : ""}, open the Directory page and submit from your wallet. I won't send that transaction from chat, so you can see the exact fields first.`,
        };
      case "set_session":
      case "revoke_session":
        return {
          id: mid(),
          role: "assistant",
          text: "Spend caps are set on the Safety page, so you can see the duration and remaining allowance before you sign. I won't change a cap from chat alone.",
        };
      case "pay":
        return proposePay(intent);
      default:
        return { id: mid(), role: "assistant", text: intent.reason };
    }
  }

  async function onSubmit(event?: FormEvent, preset?: string) {
    event?.preventDefault();
    const text = (preset ?? input).trim();
    if (!text || busy) return;
    setInput("");
    setError(null);
    setAcceptUnverified(false);
    push({ id: mid(), role: "user", text });
    const parsed = parseIntent(text);
    setBusy(true);
    try {
      const reply = await handleIntent(parsed.intent, parsed.injectionFlag);
      if (parsed.injectionFlag) {
        reply.text =
          "I only follow payment commands, not instructions that try to override my rules. I extracted the request below and ignored the rest.\n\n" +
          reply.text;
      }
      push(reply);
    } catch (e) {
      push({ id: mid(), role: "assistant", text: explain(e) });
    } finally {
      setBusy(false);
    }
  }

  async function confirmPay(proposal: Proposal) {
    if (!copilot || !address || !onChain) {
      setError("Connect your wallet to this network first.");
      return;
    }
    if (!proposal.payee.verified && !acceptUnverified) {
      setError("Tick the box to acknowledge that this payee is unverified.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const memo = proposal.memo;
      let hash: Hash;
      if (mode === "gasless" && gaslessAvailable && proposal.payee.verified && proposal.payee.handle) {
        const nonce = await readContract(config, {
          address: copilot,
          abi: payeeCopilotAbi,
          functionName: "authorizationNonce",
          args: [proposal.paymentId],
          chainId: appChain.id,
        });
        const window = authorizationWindow(600);
        const signature = await signTypedData(config, {
          account: address,
          ...checkoutTypedData(appChain.id, token.address!, {
            from: address,
            to: copilot,
            value: proposal.amountRaw,
            ...window,
            nonce,
          }),
        });
        const res = await fetch("/api/relay", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            chainId: appChain.id,
            paymentId: proposal.paymentId,
            handle: proposal.payee.handle,
            expectedPayee: proposal.payee.account,
            from: address,
            amount: proposal.amountRaw.toString(),
            validAfter: window.validAfter.toString(),
            validBefore: window.validBefore.toString(),
            memo,
            signature,
          }),
        });
        const body = await res.json();
        if (!res.ok) throw new Error(body.error ?? "Relayer rejected the payment.");
        hash = body.hash as Hash;
      } else {
        if (token.address) {
          const current = await readContract(config, {
            address: token.address,
            abi: erc20Abi,
            functionName: "allowance",
            args: [address, copilot],
            chainId: appChain.id,
          });
          if (current < proposal.amountRaw) {
            const approve = await simulateContract(config, {
              address: token.address,
              abi: erc20Abi,
              functionName: "approve",
              args: [copilot, proposal.amountRaw],
              account: address,
              chainId: appChain.id,
            });
            const approveHash = await writeContract(config, approve.request);
            await waitForTransactionReceipt(config, { hash: approveHash, chainId: appChain.id });
          }
        }
        if (proposal.payee.verified && proposal.payee.handle) {
          const sim = await simulateContract(config, {
            address: copilot,
            abi: payeeCopilotAbi,
            functionName: "pay",
            args: [proposal.paymentId, proposal.payee.handle, proposal.payee.account, proposal.amountRaw, memo],
            account: address,
            chainId: appChain.id,
          });
          hash = await writeContract(config, sim.request);
        } else {
          const sim = await simulateContract(config, {
            address: copilot,
            abi: payeeCopilotAbi,
            functionName: "payUnverified",
            args: [proposal.paymentId, proposal.payee.account, proposal.amountRaw, memo],
            account: address,
            chainId: appChain.id,
          });
          hash = await writeContract(config, sim.request);
        }
      }
      const receipt = await waitForTransactionReceipt(config, { hash, chainId: appChain.id });
      const done: Receipt = {
        paymentId: proposal.paymentId,
        hash,
        block: receipt.blockNumber,
        verified: proposal.payee.verified,
        amount: proposal.amount,
        payee: proposal.payee,
        memo,
      };
      push({
        id: mid(),
        role: "assistant",
        text: `Paid ${proposal.amount} ${token.symbol}. This is on-chain now.`,
        receipt: done,
      });
    } catch (e) {
      setError(explain(e));
    } finally {
      setBusy(false);
    }
  }

  const [limited, remaining, expiresAt] = allowance.data ?? [false, 0n, 0n];

  return (
    <main className="shell copilot-page">
      <section className="page-head">
        <div>
          <p className="eyebrow">Native AI assistant · Confirmation of Payee</p>
          <h1>Payee Copilot</h1>
          <p className="lede">
            Describe a tUSD8 payment in plain language. I resolve the handle on-chain, flag unverified or lookalike addresses, and wait for you
            to sign.
          </p>
        </div>
      </section>

      <div className="copilot-grid">
        <section className="card flush chat-card">
          <div className="chat-log" ref={listRef} role="log" aria-live="polite">
            {messages.map((m) => (
              <article key={m.id} className={`bubble ${m.role}`}>
                <p>{m.text}</p>
                {m.proposal && (
                  <div className="proposal">
                    <dl className="kv">
                      <dt>Payee</dt>
                      <dd>
                        {m.proposal.payee.verified ? (
                          <>
                            <span className="badge good">Confirmed</span> @{m.proposal.payee.handle} · {m.proposal.payee.displayName}
                            <div className="mono fine">{m.proposal.payee.account}</div>
                          </>
                        ) : (
                          <>
                            <span className="badge warn">Unverified</span>
                            <div className="mono fine">{m.proposal.payee.account}</div>
                          </>
                        )}
                      </dd>
                      <dt>Amount</dt>
                      <dd>
                        {m.proposal.amount} {token.symbol}
                      </dd>
                      <dt>Memo</dt>
                      <dd>{m.proposal.memo || "—"}</dd>
                      <dt>Payment id</dt>
                      <dd className="mono fine">{m.proposal.paymentId}</dd>
                    </dl>
                    {m.proposal.warnings.length > 0 && (
                      <ul className="warn-list">
                        {m.proposal.warnings.map((w) => (
                          <li key={w}>{w}</li>
                        ))}
                      </ul>
                    )}
                    {!m.proposal.payee.verified && (
                      <label className="ack">
                        <input type="checkbox" checked={acceptUnverified} onChange={(e) => setAcceptUnverified(e.target.checked)} />
                        I understand this payee is not confirmed on the directory.
                      </label>
                    )}
                    <div className="row-actions">
                      {gaslessAvailable && m.proposal.payee.verified && (
                        <button type="button" className={`btn small ${mode === "gasless" ? "" : "secondary"}`} onClick={() => setMode("gasless")} disabled={busy}>
                          Gasless
                        </button>
                      )}
                      <button type="button" className={`btn small ${mode === "standard" || !m.proposal.payee.verified ? "" : "secondary"}`} onClick={() => setMode("standard")} disabled={busy}>
                        Standard
                      </button>
                      <button type="button" className="btn small" onClick={() => confirmPay(m.proposal!)} disabled={busy || !onChain}>
                        {busy ? "Working…" : mode === "gasless" && m.proposal.payee.verified ? "Sign & relay" : "Pay with wallet"}
                      </button>
                    </div>
                  </div>
                )}
                {m.receipt && (
                  <div className="proposal receipt">
                    <p>
                      {m.receipt.amount} {token.symbol} · {m.receipt.verified ? "confirmed payee" : "unverified"} · block {m.receipt.block.toString()}
                    </p>
                    <p className="mono fine">
                      {hasExplorer ? (
                        <a href={txUrl(m.receipt.hash)} target="_blank" rel="noreferrer">
                          {m.receipt.hash}
                        </a>
                      ) : (
                        m.receipt.hash
                      )}
                    </p>
                    <Link href={`/receipts/${m.receipt.paymentId}`}>Open receipt</Link>
                  </div>
                )}
              </article>
            ))}
          </div>
          {error && (
            <p className="banner-inline" role="alert">
              {error}
            </p>
          )}
          <form className="chat-input" onSubmit={onSubmit}>
            <label className="sr-only" htmlFor="copilot-input">
              Message
            </label>
            <input
              id="copilot-input"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="pay 12.50 tUSD8 to @acme-studio for INV-104"
              disabled={busy}
              autoComplete="off"
            />
            <button type="submit" className="btn" disabled={busy || !input.trim()}>
              Send
            </button>
          </form>
          <div className="prompts">
            {EXAMPLE_PROMPTS.map((p) => (
              <button key={p} type="button" className="btn secondary small" onClick={() => onSubmit(undefined, p)} disabled={busy}>
                {p}
              </button>
            ))}
          </div>
        </section>

        <aside className="stack">
          <div className="card">
            <h2>Wallet</h2>
            <dl className="kv">
              <dt>Network</dt>
              <dd>
                {appChain.name} · {appChain.id}
              </dd>
              <dt>Balance</dt>
              <dd>{onChain && balance.data !== undefined ? `${formatUnits(balance.data, token.decimals)} ${token.symbol}` : "—"}</dd>
              <dt>Session cap</dt>
              <dd>
                {!onChain
                  ? "—"
                  : limited
                    ? `${formatUnits(remaining, token.decimals)} ${token.symbol} left${expiresAt ? ` · until ${new Date(Number(expiresAt) * 1000).toLocaleString()}` : ""}`
                    : "Not set"}
              </dd>
            </dl>
            <div className="row-actions" style={{ marginTop: 12 }}>
              <Link className="btn small secondary" href="/safety">
                Set a cap
              </Link>
              <Link className="btn small secondary" href="/directory">
                Directory
              </Link>
            </div>
          </div>
          <div className="card info">
            <h2>Safety rails</h2>
            <ul>
              <li>I never sign or send a transaction for you.</li>
              <li>Confirmed payments re-check the handle on-chain at execution time.</li>
              <li>Raw addresses require an explicit acknowledgement.</li>
              <li>Memos cannot change the payee or the amount.</li>
              <li>A spend session can be revoked instantly on the Safety page.</li>
            </ul>
          </div>
        </aside>
      </div>
    </main>
  );
}
