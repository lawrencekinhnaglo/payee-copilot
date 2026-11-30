# Local fork demo (not Aevum testnet)

These addresses and hashes exist only on a **local anvil fork** of Aevum (`127.0.0.1:8555`, chain `440050`). They are **not** on the public Aevum testnet (chain `44005`) and must not be pasted into DoraHacks as testnet evidence.

A fork was run on the shared box after `make deploy-fork` and `make seed-fork`. Recreate it any time with the README commands.

| Item | Value |
|---|---|
| PayeeCopilot | `0x39104588C8E6ff35CA4e70236900604B3462855d` |
| tUSD8 (real token, forked state) | `0x456569838f1d43009A91ebA4263147Afd7233483` |
| Deploy block | `4524002` |
| Deploy tx (fork only) | `0x29bbe30d6545a3b17fdbb827dd39887b796aeb06441fa47741c07ae61899652b` |
| Seeded payee `@acme-studio` | `0x1111111111111111111111111111111111111111` |
| Payer (anvil account 0) | `0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266` |
| `setSession` tx | `0xd58ad0bb48e33095e3e39870183632f25ec0770ed2208b3736ce744c226d7507` |
| Confirmed payment of 12.50 tUSD8 to `@acme-studio` for `invoice INV-104` | `0xee458c45a944b63f4f0d840ea1c2e4fd367d69b71671eda0e1692a8f4a203831` |
| After payment | payer 87.50 tUSD8, `@acme-studio` 12.50 tUSD8, `isPaid` true |

To reopen the UI against this fork (while it is still running):

```bash
# terminal 1 must already be on `make fork`
# web/.env.local already points at the contract above
make dev   # http://localhost:3000
```

Import anvil account 0 into a browser wallet **only for this local fork**, never on a real network.
