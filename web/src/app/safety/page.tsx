"use client";

import { payeeCopilotAbi, TUSD8_DECIMALS } from "@aevum-kit/aevum";
import { useState, type FormEvent } from "react";
import { formatUnits, parseUnits, type Hash } from "viem";
import { useAccount, useConfig, useReadContract } from "wagmi";
import { simulateContract, waitForTransactionReceipt, writeContract } from "wagmi/actions";
import { useToken } from "@/components/useToken";
import { explain } from "@/lib/errors";
import { useNetwork } from "@/lib/network";

const PRESETS = [
  { label: "1 hour", seconds: 60 * 60 },
  { label: "24 hours", seconds: 24 * 60 * 60 },
  { label: "7 days", seconds: 7 * 24 * 60 * 60 },
];

export default function SafetyPage() {
  const { net } = useNetwork();
  const copilot = net.copilot;
  const config = useConfig();
  const token = useToken();
  const { address, isConnected, chainId } = useAccount();
  const onChain = isConnected && chainId === net.chain.id && Boolean(address);
  const [cap, setCap] = useState("50");
  const [duration, setDuration] = useState(24 * 60 * 60);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hash, setHash] = useState<Hash | null>(null);

  const session = useReadContract({
    address: copilot,
    abi: payeeCopilotAbi,
    functionName: "sessionOf",
    args: address ? [address] : undefined,
    chainId: net.chain.id,
    query: { enabled: onChain && Boolean(copilot) },
  });
  const remaining = useReadContract({
    address: copilot,
    abi: payeeCopilotAbi,
    functionName: "remainingAllowance",
    args: address ? [address] : undefined,
    chainId: net.chain.id,
    query: { enabled: onChain && Boolean(copilot) },
  });

  async function run(fn: "setSession" | "revokeSession", args: readonly unknown[]) {
    if (!copilot || !address || !onChain) {
      setError("Connect your wallet to this network first.");
      return;
    }
    setBusy(true);
    setError(null);
    setHash(null);
    try {
      const sim = await simulateContract(config, {
        address: copilot,
        abi: payeeCopilotAbi,
        functionName: fn,
        args,
        account: address,
        chainId: net.chain.id,
      } as never);
      const tx = await writeContract(config, sim.request);
      await waitForTransactionReceipt(config, { hash: tx, chainId: net.chain.id });
      setHash(tx);
      await Promise.all([session.refetch(), remaining.refetch()]);
    } catch (e) {
      setError(explain(e));
    } finally {
      setBusy(false);
    }
  }

  function onSet(e: FormEvent) {
    e.preventDefault();
    void run("setSession", [parseUnits(cap || "0", token.decimals ?? TUSD8_DECIMALS), BigInt(duration)]);
  }

  const s = session.data;
  const r = remaining.data;
  const active = r?.[0] && r[1] > 0n;

  return (
    <main className="shell">
      <section className="page-head">
        <div>
          <p className="eyebrow">Safety, trust and controls</p>
          <h1>Spend session</h1>
          <p className="lede">
            Set a cap and an expiry before you (or an assistant proposing payments) start work. Revoke instantly if a key or a session feels wrong.
          </p>
        </div>
      </section>

      {!copilot ? (
        <div className="card empty">Set NEXT_PUBLIC_COPILOT_{net.key.toUpperCase()} in web/.env.local after you deploy.</div>
      ) : (
        <section className="grid-2">
          <form className="card" onSubmit={onSet}>
            <h2>Set a cap</h2>
            <p className="sub">Between 5 minutes and 30 days. Setting a new session resets spent to zero.</p>
            <label>
              Cap ({token.symbol})
              <input value={cap} onChange={(e) => setCap(e.target.value)} inputMode="decimal" required />
            </label>
            <fieldset className="presets">
              <legend>Duration</legend>
              {PRESETS.map((p) => (
                <label key={p.seconds} className="ack">
                  <input type="radio" name="duration" checked={duration === p.seconds} onChange={() => setDuration(p.seconds)} />
                  {p.label}
                </label>
              ))}
            </fieldset>
            <button type="submit" className="btn" disabled={busy || !onChain}>
              {busy ? "Working…" : "Set session"}
            </button>
            <button type="button" className="btn secondary" disabled={busy || !onChain} onClick={() => void run("revokeSession", [])}>
              Revoke session now
            </button>
            {error && <p className="banner-inline">{error}</p>}
            {hash && <p className="fine mono">Transaction {hash}</p>}
          </form>

          <div className="card">
            <h2>Current session</h2>
            {!onChain ? (
              <p className="fine">Connect your wallet to see it.</p>
            ) : s ? (
              <dl className="kv">
                <dt>Status</dt>
                <dd>{active ? <span className="badge good">Active</span> : s.expiresAt === 0n && s.cap === 0n ? "Not set" : <span className="badge warn">Inactive</span>}</dd>
                <dt>Cap</dt>
                <dd>{formatUnits(s.cap, token.decimals)} {token.symbol}</dd>
                <dt>Spent</dt>
                <dd>{formatUnits(s.spent, token.decimals)} {token.symbol}</dd>
                <dt>Remaining</dt>
                <dd>{r?.[0] ? `${formatUnits(r[1], token.decimals)} ${token.symbol}` : "Unlimited (no session)"}</dd>
                <dt>Expires</dt>
                <dd>{s.expiresAt > 1n ? new Date(Number(s.expiresAt) * 1000).toLocaleString() : "—"}</dd>
              </dl>
            ) : (
              <p className="fine">Loading…</p>
            )}
          </div>
        </section>
      )}
    </main>
  );
}
