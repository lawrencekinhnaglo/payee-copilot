# Aevum testnet deploy status

Updated: 2026-12-08 ~23:00 HKT (Asia/Hong_Kong)

## Success criteria

- [x] Live PayeeCopilot on Aevum testnet (chain 44005)
- [x] Handle registered: `acme-studio` → 0xB8ED31b82754cfEB0f26399C17eA743766388B55
- [x] Confirmed tUSD8 payment via `pay(... expectedPayee ...)` (not payUnverified)
- [ ] Demo video recorded
- [ ] DoraHacks submission (Lawrence only; not done here)

## Addresses

| Item | Value |
|------|-------|
| PayeeCopilot | `0x434886C0809a033A5768e772631C1628C061d95a` |
| tUSD8 | `0x456569838f1d43009A91ebA4263147Afd7233483` |
| Deployer / payer / payee (demo) | `0xB8ED31b82754cfEB0f26399C17eA743766388B55` |
| Handle | `acme-studio` (Acme Studio Ltd) |
| Deploy block | `5205227` |
| Payment block | `5205265` |
| Payment id | `0x78eaff4d3dd94924818f97669865e7ec5c728a4d0462a303cad03e69506e4f1f` |
| Amount | 1 tUSD8 (raw 1000000, 6 decimals) |

## Explorer links

- Contract: https://explorer-test.qday.info/address/0x434886C0809a033A5768e772631C1628C061d95a
- Deploy tx: https://explorer-test.qday.info/tx/0xd5ea69925d25d6aab05e5600eb7dddfa84e7ff3a2b53ade7002d3af8f93dc978
- Register tx: https://explorer-test.qday.info/tx/0x04a1d229ebd14f1f68a2b7512b83e7eee2e8481b72da6f8b44a26d89bcaca029
- Approve tx: https://explorer-test.qday.info/tx/0x1899f6b4e2b62dd0b681a0171b3eadbae484517bce9dd4ade0e7fe810f2b09a5
- Confirmed pay tx: https://explorer-test.qday.info/tx/0xc955db627a82e573f0039741be80b6784baf50144d3c5bcafbf241202ac095e9

## Balances left (after deploy + register + approve + pay)

- ~0.9979 tQDAY gas remaining (started at 1.0)
- 5 tUSD8 remaining (self-pay confirmed path; allowance left 1 tUSD8)

## Local config updated

- `web/.env.local`: `NEXT_PUBLIC_COPILOT_AEVUM`, `NEXT_PUBLIC_DEPLOY_BLOCK_AEVUM` (file stays gitignored)
- `SUBMISSION_DRAFT.md`: evidence filled (may stay untracked)
- `README.md`: live Aevum addresses section (to be committed/pushed)

## Not done (by design)

- No DoraHacks registration or submit
- No payout address filled
- No private keys printed or committed
