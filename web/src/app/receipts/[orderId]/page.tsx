"use client";

import { addressUrl, payeeCopilotAbi, txUrl } from "@aevum-kit/aevum";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { formatUnits, isHash, isHex, parseEventLogs, type Hex } from "viem";
import { useReadContract, useTransactionReceipt } from "wagmi";
import { useToken } from "@/components/useToken";
import { networkByChainId } from "@/lib/env";
import { useNetwork } from "@/lib/network";
import { orderLabel } from "@/lib/order";

const ZERO = "0x0000000000000000000000000000000000000000";

export default function ReceiptPage() {
  const { net: appNet } = useNetwork();
  const params = useParams<{ orderId: string }>();
  const search = useSearchParams();
  const net = networkByChainId(Number(search.get("chain"))) ?? appNet;
  const appChain = net.chain;
  const copilotAddress = net.copilot;
  const hasExplorer = net.hasExplorer;
  const paymentId = params.orderId;
  const rawTx = search.get("tx");
  const tx = rawTx && isHash(rawTx) ? rawTx : undefined;
  const valid = isHex(paymentId) && paymentId.length === 66;
  const token = useToken();

  const payment = useReadContract({
    address: copilotAddress,
    abi: payeeCopilotAbi,
    functionName: "paymentOf",
    args: valid ? [paymentId as Hex] : undefined,
    chainId: appChain.id,
    query: { enabled: valid && Boolean(copilotAddress) },
  });
  const receipt = useTransactionReceipt({ hash: tx, chainId: appChain.id, query: { enabled: Boolean(tx) } });

  if (!valid) {
    return (
      <main className="shell">
        <h1>Receipt not found</h1>
        <p className="lede">Payment ids are 32-byte hex values (0x + 64 characters).</p>
      </main>
    );
  }

  const p = payment.data;
  const paid = Boolean(p && p.payer !== ZERO);
  const paidLog =
    receipt.data && copilotAddress
      ? parseEventLogs({ abi: payeeCopilotAbi, logs: receipt.data.logs, eventName: "Paid" }).find(
          (l) => l.address.toLowerCase() === copilotAddress.toLowerCase() && l.args.paymentId.toLowerCase() === paymentId.toLowerCase(),
        )
      : undefined;

  return (
    <main className="shell" style={{ maxWidth: 760 }}>
      <div>
        <p className="eyebrow">Receipt · read from {appChain.name}</p>
        <h1>Payment {orderLabel(paymentId as Hex)}</h1>
      </div>

      <section className="card stack">
        {!copilotAddress ? (
          <p style={{ color: "var(--text-muted)" }}>No PayeeCopilot is configured for {appChain.name} in this app.</p>
        ) : payment.isLoading ? (
          <p className="empty">Reading paymentOf…</p>
        ) : payment.isError ? (
          <p className="empty">Couldn&apos;t read the contract.</p>
        ) : !paid ? (
          <div className="stack">
            <span className="status-pill warn">Not paid</span>
            <p>No payment is recorded for this id on {appChain.name}.</p>
          </div>
        ) : (
          <div className="stack">
            <span className={`status-pill ${p!.verified ? "ok" : "warn"}`}>{p!.verified ? "Confirmed payee" : "Unverified payee"}</span>
            <dl className="kv">
              <dt>Amount</dt>
              <dd>
                {formatUnits(p!.amount, token.decimals)} {token.symbol}
              </dd>
              <dt>Payer</dt>
              <dd className="mono fine">
                {hasExplorer ? (
                  <a href={addressUrl(p!.payer)} target="_blank" rel="noreferrer">
                    {p!.payer}
                  </a>
                ) : (
                  p!.payer
                )}
              </dd>
              <dt>Payee</dt>
              <dd className="mono fine">
                {hasExplorer ? (
                  <a href={addressUrl(p!.payee)} target="_blank" rel="noreferrer">
                    {p!.payee}
                  </a>
                ) : (
                  p!.payee
                )}
              </dd>
              <dt>Handle hash</dt>
              <dd className="mono fine">{p!.verified ? p!.handleHash : "— (unverified)"}</dd>
              <dt>Memo hash</dt>
              <dd className="mono fine">{p!.memoHash}</dd>
              <dt>Paid at</dt>
              <dd>{new Date(Number(p!.paidAt) * 1000).toLocaleString()}</dd>
              {paidLog && (
                <>
                  <dt>Memo (from event)</dt>
                  <dd>{paidLog.args.memo || "—"}</dd>
                </>
              )}
              {tx && (
                <>
                  <dt>Transaction</dt>
                  <dd className="mono fine">
                    {hasExplorer ? (
                      <a href={txUrl(tx)} target="_blank" rel="noreferrer">
                        {tx}
                      </a>
                    ) : (
                      tx
                    )}
                    {paidLog ? " · matches this payment" : receipt.isLoading ? " · checking…" : " · not confirmed as this payment"}
                  </dd>
                </>
              )}
            </dl>
          </div>
        )}
      </section>
      <p>
        <Link href="/activity">Back to activity</Link>
        {" · "}
        <Link href="/copilot">Copilot</Link>
      </p>
    </main>
  );
}
