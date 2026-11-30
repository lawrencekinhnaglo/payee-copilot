import type { Metadata } from "next";
import { links, TUSD8_ADDRESS } from "@aevum-kit/aevum";
import { repoUrl } from "@/lib/env";

export const metadata: Metadata = { title: "Docs" };

function Code({ children }: { children: string }) {
  return (
    <pre className="code">
      <code>{children.trim()}</code>
    </pre>
  );
}

export default function DocsPage() {
  return (
    <main className="shell">
      <div className="page-head">
        <div>
          <p className="eyebrow">Docs</p>
          <h1>Payee Copilot on Aevum</h1>
          <p className="lede">
            A Confirmation-of-Payee assistant for tUSD8 payments on QDay Aevum testnet. Built on the Aevum Starter Kit (MIT, PQA Labs). Full
            setup is in the repository README.
          </p>
        </div>
        <a className="btn secondary" href={repoUrl} target="_blank" rel="noreferrer">
          Source
        </a>
      </div>

      <section className="card">
        <h2 id="problem">The problem</h2>
        <p>
          Stablecoin payments still fail the way bank transfers used to: a mistyped address, a lookalike wallet, or an assistant that follows a
          poisoned memo and sends funds to the wrong place. Payee Copilot binds a human handle to an on-chain address, re-checks that binding
          when the payment executes, and keeps a human in the loop for every signature.
        </p>
      </section>

      <section className="card">
        <h2 id="flow">Core workflow</h2>
        <ol>
          <li>A payee registers a handle (for example <code>acme-studio</code>) from their own wallet.</li>
          <li>The payer sets an optional spend session (cap + expiry) on the Safety page. It can be revoked instantly.</li>
          <li>The payer tells the assistant: “pay 12.50 tUSD8 to @acme-studio for INV-104”.</li>
          <li>The assistant looks the handle up on-chain, flags unverified or lookalike addresses, and shows a confirmation card.</li>
          <li>The payer signs in their wallet (standard approve + pay, or gasless EIP-3009). The contract re-resolves the handle and moves tUSD8.</li>
          <li>The <code>Paid</code> event is the receipt. Activity and the receipt page read it from the chain.</li>
        </ol>
      </section>

      <section className="card">
        <h2 id="network">Network details</h2>
        <dl className="kv">
          <dt>Network</dt>
          <dd>QDay Aevum Testnet</dd>
          <dt>Chain ID</dt>
          <dd>44005</dd>
          <dt>RPC</dt>
          <dd>https://rpc-test.qday.info (HTTPS; no WebSocket)</dd>
          <dt>Explorer</dt>
          <dd>
            <a href={links.explorer} target="_blank" rel="noreferrer">
              explorer-test.qday.info
            </a>
          </dd>
          <dt>tUSD8</dt>
          <dd>
            <code>{TUSD8_ADDRESS}</code> · 6 decimals · EIP-2612 + EIP-3009
          </dd>
          <dt>EVM</dt>
          <dd>Shanghai (compile with evm_version = shanghai)</dd>
          <dt>Faucet</dt>
          <dd>
            <a href={links.faucetWeb} target="_blank" rel="noreferrer">
              faucet.qday.info
            </a>{" "}
            or Discord <code>/faucet</code>
          </dd>
        </dl>
      </section>

      <section className="card">
        <h2 id="safety">Safety controls</h2>
        <ul>
          <li>The assistant never holds a key and never auto-sends.</li>
          <li>
            Confirmed payments take an <code>expectedPayee</code> argument. If the handle was rotated between lookup and execution, the transaction
            reverts.
          </li>
          <li>Unverified (raw address) payments use a distinct function, plus a UI acknowledgement.</li>
          <li>Session caps, expiry (5 minutes to 30 days) and instant revoke are enforced on-chain.</li>
          <li>Memos are not instructions. The parser treats text after “for” / “memo” as a memo only, and flags injection phrasing.</li>
          <li>The gasless relayer only calls <code>payWithAuthorization</code>, only for a confirmed handle, and only up to a max amount.</li>
        </ul>
      </section>

      <section className="card">
        <h2 id="run">Run it locally</h2>
        <Code>{`
git clone --recursive <your-repo>
cd payee-copilot
make install
make fork                 # terminal 1, local copy of Aevum (chain 440050)
make deploy-fork          # prints PayeeCopilot
make seed-fork COPILOT=0x...
make deal TO=<your wallet>
# set web/.env.local (see .env.example)
make dev                  # http://localhost:3000
        `}</Code>
        <p className="fine">
          Official challenge page:{" "}
          <a href="https://dorahacks.io/hackathon/qday/detail" target="_blank" rel="noreferrer">
            DoraHacks
          </a>
          . Brief:{" "}
          <a href="https://qday.io/builder-challenge" target="_blank" rel="noreferrer">
            qday.io/builder-challenge
          </a>
          .
        </p>
      </section>
    </main>
  );
}
