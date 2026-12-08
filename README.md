# Payee Copilot

An assistant that confirms **who you are paying** before any **tUSD8** leaves your wallet, on **QDay Aevum testnet** (chain `44005`).

Built for [Aevum Builder Challenge #1 (QDay)](https://qday.io/builder-challenge).  
**Tracks:** Native AI Assistants (primary), Confirmation of Payee (secondary).

Based on the [Aevum Starter Kit](https://github.com/qday-io/aevum-starter-kit) (MIT, PQA Labs). This repository keeps the kit's `LICENSE`, chain helpers, EIP-3009 plumbing and Shanghai-safe Foundry setup, and replaces the sample checkout with a payee directory, spend sessions, and a human-in-the-loop payment assistant.

> **Judging counts activity on Aevum.** All settlement in this project is designed to happen on Aevum testnet (or a local fork of it). Settling only on another chain does not count.

## The problem

Stablecoin transfers still fail in ordinary ways: a mistyped address, a lookalike wallet, or a helper that treats a poisoned memo as an instruction and sends funds to the wrong place. Payee Copilot gives a payer a human handle, an on-chain confirmation of that handle at execution time, a spend cap they can revoke instantly, and an assistant that **proposes** payments but **never signs**.

## What you can do

1. A merchant or contractor registers a handle (`acme-studio`) bound to their wallet.
2. A payer optionally opens a spend session (cap + expiry) and can revoke it at any time.
3. The payer tells the assistant, in plain language: `pay 12.50 tUSD8 to @acme-studio for invoice INV-104`.
4. The assistant resolves the handle on-chain, flags unverified or lookalike addresses, and shows a confirmation card. Instruction-like text in a memo is treated only as a memo.
5. The payer signs in their wallet — standard `approve` + `pay`, or gasless EIP-3009 via the relayer. The contract re-checks the handle and the optional cap, then moves tUSD8.
6. The `Paid` event is the receipt. The Activity and Receipt pages read it from the chain (in 1,000-block chunks, which is Aevum's `eth_getLogs` limit).

## Architecture

```
Payer wallet ── viem / wagmi ── PayeeCopilot.sol (Aevum 44005)
                                   ├─ handle directory (register / rotate / revoke)
                                   ├─ session cap + expiry + instant revoke
                                   └─ pay / payUnverified / payWithAuthorization
Assistant (in-browser parser + on-chain tools)
                                   └─ never holds a key, never auto-sends
Optional relayer (Next.js /api/relay)
                                   └─ only payWithAuthorization, confirmed handle, max amount
tUSD8  0x456569838f1d43009A91ebA4263147Afd7233483
```

The official ERC-8004 registry is not open for this challenge (see the starter kit docs, 20 Nov 2026). Confirmation of Payee is implemented here as an application-level directory on the same contract that settles tUSD8.

The default assistant is a **deterministic payment parser with allowlisted tools**, not a cloud LLM, so a demo never depends on an API key and a memo cannot jailbreak a model into changing the payee or the amount. That is a deliberate safety choice for this prototype.

## Network details

| | |
|---|---|
| Network | QDay Aevum Testnet |
| Chain ID | `44005` |
| RPC | `https://rpc-test.qday.info` (HTTPS only, no WebSocket) |
| Explorer | https://explorer-test.qday.info |
| Gas token | tQDAY (18 decimals) |
| EVM | **Shanghai** (`evm_version = "shanghai"`, `via_ir = true`) |
| tUSD8 | [`0x456569838f1d43009A91ebA4263147Afd7233483`](https://explorer-test.qday.info/address/0x456569838f1d43009A91ebA4263147Afd7233483), 6 decimals, EIP-2612 + EIP-3009, domain `name: "tUSD8"`, `version: "2"` |
| Multicall3 | `0xcA11bde05977b3631167028862bE2a173976CA11` |
| Web faucet | https://faucet.qday.info/en |
| Discord faucet | Verify, then `/faucet <address>` in `#faucet` (1 tQDAY + 5 tUSD8, once) |

## How to run

You need Node 22+, [pnpm](https://pnpm.io/installation) and [Foundry](https://book.getfoundry.sh/getting-started/installation) (`foundryup`).

```bash
git clone --recursive <your-repo-url>
cd payee-copilot
make install          # Solidity libs + JS packages
make check            # build, Shanghai opcode check, unit tests, fork tests, typecheck
```

### Local fork of Aevum (no testnet funds needed)

```bash
# terminal 1
make fork             # 127.0.0.1:8555, chain 440050, real tUSD8 state

# terminal 2
make deploy-fork      # prints PayeeCopilot
make seed-fork COPILOT=0x<address from deploy-fork>
make deal TO=0x<your wallet>          # 100 tUSD8 + tQDAY, on the fork only

cp web/.env.example web/.env.local
#   NEXT_PUBLIC_NETWORKS=fork,aevum
#   NEXT_PUBLIC_COPILOT_FORK=<address from deploy-fork>
#   RELAYER_PRIVATE_KEY=<an anvil default key, optional, gasless on the fork only>
make dev              # http://localhost:3000
```

Use the **Local fork / Aevum testnet** switcher in the header. The fork has its own chain ID (`440050`) so signatures cannot be replayed on the real testnet.

Demo payees created by `make seed-fork` / `make seed-local`:

| Handle | Display name | Address |
|---|---|---|
| `acme-studio` | Acme Studio Ltd | `0x1111111111111111111111111111111111111111` |
| `alice-design` | Alice Chen Design | `0x2222222222222222222222222222222222222222` |
| `hk-landlord` | HK Landlord Co | `0x3333333333333333333333333333333333333333` |

Try: `pay 12.50 tUSD8 to @acme-studio for invoice INV-104`.

A recorded local-fork run (addresses and transaction hashes, **not** testnet evidence) is in [`docs/LOCAL_FORK.md`](docs/LOCAL_FORK.md).

### Empty local chain

`make anvil` + `make deploy-local` + `make seed-local COPILOT=0x...` + `make mint TO=0x... CHECKOUT=0x...` (the mint target name is historical; pass the PayeeCopilot address as `CHECKOUT`).

### Aevum testnet

**Live deployment (8 Dec 2026):**

| | |
|---|---|
| PayeeCopilot | [`0x434886C0809a033A5768e772631C1628C061d95a`](https://explorer-test.qday.info/address/0x434886C0809a033A5768e772631C1628C061d95a) |
| Deploy block | `5205227` |
| Deploy tx | [`0xd5ea69925d25d6aab05e5600eb7dddfa84e7ff3a2b53ade7002d3af8f93dc978`](https://explorer-test.qday.info/tx/0xd5ea69925d25d6aab05e5600eb7dddfa84e7ff3a2b53ade7002d3af8f93dc978) |
| Demo handle | `@acme-studio` → `0xB8ED31b82754cfEB0f26399C17eA743766388B55` |
| Confirmed pay (1 tUSD8) | [`0xc955db627a82e573f0039741be80b6784baf50144d3c5bcafbf241202ac095e9`](https://explorer-test.qday.info/tx/0xc955db627a82e573f0039741be80b6784baf50144d3c5bcafbf241202ac095e9) |

Keep the deployer key out of files and shell history.

```bash
cast wallet import aevum-deployer --interactive   # TEST wallet only
cast wallet address --account aevum-deployer      # fund this address from the faucet
make deploy-aevum ACCOUNT=aevum-deployer
```

Then set `NEXT_PUBLIC_COPILOT_AEVUM=0x434886C0809a033A5768e772631C1628C061d95a` and `NEXT_PUBLIC_DEPLOY_BLOCK_AEVUM=5205227` in `web/.env.local`, and add `aevum` to `NEXT_PUBLIC_NETWORKS`.

Register real handles from the Directory page (the seed addresses are for local/fork only). Contract verification on the explorer is not working yet; link this repo and the deployment address in the submission instead.

### Docker

```bash
docker build --build-arg NEXT_PUBLIC_COPILOT_AEVUM=0x... --build-arg NEXT_PUBLIC_DEPLOY_BLOCK_AEVUM=<block> -t payee-copilot .
docker run --rm -p 3000:3000 payee-copilot
# or
NEXT_PUBLIC_COPILOT_AEVUM=0x... docker compose up --build
```

`NEXT_PUBLIC_*` values are inlined at **build** time.

## Project layout

```
contracts/src/PayeeCopilot.sol   Confirmation of Payee + session caps + tUSD8 settlement
contracts/src/Checkout.sol       Starter-kit reference (still tested, not used by the app)
web/src/app/copilot              Assistant UI
web/src/app/directory            Register / look up / rotate / revoke a handle
web/src/app/safety               Spend cap, expiry, instant revoke
web/src/app/activity             Paid events (chunked logs)
web/src/app/receipts             On-chain receipt
web/src/lib/intent.ts            Deterministic parser + injection flag
packages/aevum                   Chain config, ABIs, handle helpers (from the kit, extended)
Dockerfile, docker-compose.yml   Packaged prototype UI
SUBMISSION_DRAFT.md              DoraHacks fields (not submitted)
docs/STARTER-KIT-README.md       Original starter-kit README
```

## Commands

```
make install        Fetch Solidity libs and JS packages
make build          Compile contracts and check they are Shanghai-safe
make test           Unit tests (local, no network)
make test-fork      Tests against the real tUSD8 on a local fork of Aevum
make check          Build, tests and typecheck
make anvil          Empty local chain (31337) with Aevum's EVM rules
make fork           Local copy of Aevum testnet on 127.0.0.1:8555 (chain 440050)
make deploy-local   Deploy MockUSD8 + PayeeCopilot to `make anvil`
make deploy-fork    Deploy PayeeCopilot (real tUSD8) to `make fork`
make deploy-aevum   Deploy PayeeCopilot to Aevum testnet (ACCOUNT=<keystore>)
make seed-local     Register demo payees on `make anvil` (COPILOT=)
make seed-fork      Register demo payees on `make fork` (COPILOT=)
make mint           `make anvil` only: mint MockUSD8 (TO=, CHECKOUT=, AMOUNT=)
make deal           `make fork` only: give TO tUSD8 and tQDAY
make dev            Start the web app on http://localhost:3000
```

## Safety model

- The assistant never holds a private key and never sends a transaction on its own.
- Confirmed payments require `expectedPayee` to match the handle at execution time (`PayeeMismatch` otherwise).
- Unverified payments go through a distinct function (`payUnverified`) and a UI acknowledgement.
- Session caps: 5 minutes to 30 days, remaining allowance enforced on-chain, `revokeSession` is immediate. If a session was set and then expired or revoked, further payments revert until a new session is opened. If no session was ever set, payments are allowed and the UI warns.
- Memos are at most 140 characters, stored as a hash on-chain and in full on the `Paid` event. The parser does not re-interpret memo text as a command.
- The relayer only calls `payWithAuthorization`, only for a confirmed handle, only up to `RELAYER_MAX_AMOUNT` (default 20 tUSD8), after simulation, with per-IP and per-payer rate limits.
- Compile for Shanghai. Cancun builds will deploy and then fail with `invalid opcode`.

This is a **testnet prototype**, not an audited production payment processor. Do not use it with funds of value.

## License and credit

MIT. This project is based on Aevum Starter Kit (MIT, © 2026 PQA Labs). The original `LICENSE` and `NOTICE.md` are kept. Third-party dependency licenses are listed in `NOTICE.md`. New contract and app code in this repository is also MIT.

Public repository: `https://github.com/lawrencekinhnaglo/payee-copilot`.
