"use client";

import { payeeCopilotAbi } from "@aevum-kit/aevum";
import { useState, type FormEvent } from "react";
import { isAddress, zeroAddress, type Address, type Hash } from "viem";
import { useAccount, useConfig, useReadContract } from "wagmi";
import { simulateContract, waitForTransactionReceipt, writeContract } from "wagmi/actions";
import { explain } from "@/lib/errors";
import { useNetwork } from "@/lib/network";
import { short } from "@/lib/order";

export default function DirectoryPage() {
  const { net } = useNetwork();
  const copilot = net.copilot;
  const config = useConfig();
  const { address, isConnected, chainId } = useAccount();
  const onChain = isConnected && chainId === net.chain.id && Boolean(address);

  const [handle, setHandle] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [lookup, setLookup] = useState("");
  const [rotateTo, setRotateTo] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hash, setHash] = useState<Hash | null>(null);

  const mine = useReadContract({
    address: copilot,
    abi: payeeCopilotAbi,
    functionName: "handleHashOf",
    args: address ? [address] : undefined,
    chainId: net.chain.id,
    query: { enabled: onChain && Boolean(copilot) },
  });
  const lookupResult = useReadContract({
    address: copilot,
    abi: payeeCopilotAbi,
    functionName: "payeeOf",
    args: [lookup.trim()],
    chainId: net.chain.id,
    query: { enabled: Boolean(copilot) && lookup.trim().length >= 3 },
  });

  async function send(fn: "register" | "updateDisplayName" | "rotateAccount" | "revokePayee", args: readonly unknown[]) {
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
      await mine.refetch();
    } catch (e) {
      setError(explain(e));
    } finally {
      setBusy(false);
    }
  }

  function onRegister(e: FormEvent) {
    e.preventDefault();
    void send("register", [handle.trim(), displayName.trim()]);
  }

  const registered = mine.data && mine.data !== "0x0000000000000000000000000000000000000000000000000000000000000000";
  const found = lookupResult.data && lookupResult.data[0] !== zeroAddress;

  return (
    <main className="shell">
      <section className="page-head">
        <div>
          <p className="eyebrow">Confirmation of Payee</p>
          <h1>Payee directory</h1>
          <p className="lede">
            Register a human handle bound to your wallet. Payers resolve it on-chain at payment time, so a swapped address cannot sneak through.
          </p>
        </div>
      </section>

      {!copilot ? (
        <div className="card empty">Set NEXT_PUBLIC_COPILOT_{net.key.toUpperCase()} in web/.env.local after you deploy.</div>
      ) : (
        <section className="grid-2">
          <form className="card" onSubmit={onRegister}>
            <h2>{registered ? "Your handle" : "Register your handle"}</h2>
            <p className="sub">3 to 32 characters, letters, numbers and single hyphens. One active handle per wallet.</p>
            {!registered ? (
              <>
                <label>
                  Handle
                  <input value={handle} onChange={(e) => setHandle(e.target.value)} placeholder="acme-studio" required minLength={3} maxLength={32} />
                </label>
                <label>
                  Display name
                  <input value={displayName} onChange={(e) => setDisplayName(e.target.value)} placeholder="Acme Studio Ltd" required maxLength={64} />
                </label>
                <button type="submit" className="btn" disabled={busy || !onChain}>
                  {busy ? "Working…" : "Register"}
                </button>
              </>
            ) : (
              <>
                <p className="fine mono">Your handle hash: {short(mine.data!, 10, 8)}</p>
                <label>
                  New display name
                  <input value={displayName} onChange={(e) => setDisplayName(e.target.value)} placeholder="Updated name" maxLength={64} />
                </label>
                <button
                  type="button"
                  className="btn"
                  disabled={busy || !displayName.trim()}
                  onClick={() => void send("updateDisplayName", [displayName.trim()])}
                >
                  Update name
                </button>
                <label>
                  Rotate to a new address
                  <input value={rotateTo} onChange={(e) => setRotateTo(e.target.value)} placeholder="0x…" />
                </label>
                <button
                  type="button"
                  className="btn secondary"
                  disabled={busy || !isAddress(rotateTo)}
                  onClick={() => void send("rotateAccount", [rotateTo as Address])}
                >
                  Rotate account
                </button>
                <button type="button" className="btn secondary" disabled={busy} onClick={() => void send("revokePayee", [])}>
                  Revoke handle
                </button>
              </>
            )}
            {error && <p className="banner-inline">{error}</p>}
            {hash && <p className="fine mono">Transaction {hash}</p>}
          </form>

          <div className="card">
            <h2>Look up a payee</h2>
            <p className="sub">This is the same on-chain lookup the assistant uses before proposing a payment.</p>
            <label>
              Handle
              <input value={lookup} onChange={(e) => setLookup(e.target.value)} placeholder="alice-design" />
            </label>
            {lookup.trim().length >= 3 && lookupResult.isFetched && (
              found ? (
                <dl className="kv">
                  <dt>Handle</dt>
                  <dd>@{lookupResult.data[1]}</dd>
                  <dt>Name</dt>
                  <dd>{lookupResult.data[2]}</dd>
                  <dt>Address</dt>
                  <dd className="mono fine">{lookupResult.data[0]}</dd>
                  <dt>Status</dt>
                  <dd>{lookupResult.data[5] ? <span className="badge good">Active</span> : <span className="badge warn">Revoked</span>}</dd>
                </dl>
              ) : (
                <p className="fine">No payee is registered under that handle.</p>
              )
            )}
          </div>
        </section>
      )}
    </main>
  );
}
