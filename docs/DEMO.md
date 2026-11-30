# 3-minute demo script

**Setup:** open the deployed app (or `npm run dev --workspace frontend`), MetaMask on Polygon Amoy,
and this page for links. Everything below already happened on chain and can be verified independently.

- Escrow: <https://amoy.polygonscan.com/address/0x5FCeCa6BF91E6b6db9c5F6602C1019132ac6e0aA>
- Token: <https://amoy.polygonscan.com/address/0x06289D9c452369abcb9bc1b5D6Adf80982C5679C>

## 0:00 — The problem (20 s)

"An exporter shipping to a new buyer has to choose between trusting the buyer and trusting a
custodian. We replaced the custodian with a contract the buyer can read before sending money."

## 0:20 — Sign in without a password (20 s)

Click **Sign in** → MetaMask → sign the message. Say: "This is EIP-4361. It costs no gas, proves the
wallet, and the server stores the session in an httpOnly cookie. There is no password database."

## 0:40 — Role-aware dashboard (25 s)

Point at the role tabs. "The same deal looks different to each party: the exporter sees *Mark
shipped*, the importer sees *Approve*, the arbiter sees *Resolve*. Nobody is shown an action the
contract would reject."

## 1:05 — Open a deal (35 s)

**New deal** → importer `0xf0647cC3Cfaeab47381f4e7F08cEFb4504F3e131`, arbiter
`0x0fD2D4FB480a0131ee5FeBF0ad777D805563e20f`, 1,000 mDDSC, 30 days, 7-day window. Submit.
Show the fund link and QR. "The importer funds from their own wallet; the exporter never touches the
money."

## 1:40 — The happy path, already on chain

Open the settled deal:
<https://amoy.polygonscan.com/address/0x5FCeCa6BF91E6b6db9c5F6602C1019132ac6e0aA>

| Step | Transaction |
|---|---|
| Open | <https://amoy.polygonscan.com/tx/0x0b5c17bd883283ff15756f4c3649ceb051320e32924e2705f84de0a2f089fa45> |
| Fund | <https://amoy.polygonscan.com/tx/0x2712aadf1a2bf7b4a2eca33ca1f764824612197267f54ba90625ec156bf566e5> |
| Ship | <https://amoy.polygonscan.com/tx/0xa7931bb946c3420d42e7f9e421fe43c989868cf34ec1f7c54d02fb8c308cdde6> |
| Approve | <https://amoy.polygonscan.com/tx/0x0af4e302f4cff2f49d0f810b2665bf559708090aa747eb88d028d51442b1ae98> |

Say: "Approval paid the exporter immediately: 990 out, 10 fee, in the same transaction. The old
design made them wait for a deadline — that is gone."

## 2:10 — The dispute path

| Step | Transaction |
|---|---|
| Open | <https://amoy.polygonscan.com/tx/0xf6266189fd3bbbfa45b617482d6e95c8ca13d678921b11f371f8877ab85a9aa3> |
| Fund | <https://amoy.polygonscan.com/tx/0x625ccb6439a9cbcf1073aa551b3832ec4caaa0269030eee36ba5da0bea15a2be> |
| Ship | <https://amoy.polygonscan.com/tx/0xd8ac17e494b9857a8f44d9deeb62f57d3054b91364401bfdc1e40e4ffc7e1f13> |
| Dispute | <https://amoy.polygonscan.com/tx/0x02a8230fa119f97249cb3bfaa3a08681ee2c01d4aadc14a1db5036471aa2e0c2> |
| Resolve 40% | <https://amoy.polygonscan.com/tx/0x5cd4c12c8cb165eed408789a0c94523bec9d1aab76e993a9c9035968327e96e6> |

"The arbiter chose 4,000 bps to the importer. The contract paid 400 to the buyer, 594 to the seller
and 6 fee — 1,000 in total, no dust stranded. The split is arithmetic, not a promise."

## 2:40 — Seed data and honesty (20 s)

Three more deals are seeded in different states:
unfunded `0xea20ba55…`, funded `0xbe8e1202…`, shipped `0x4ce5e8ab…` (full IDs in `FINAL-REPORT.md`).
End with: "It is a testnet demo with a mock token, one arbiter and no audit. The next step is a
regulated stablecoin and a 2-of-3 arbiter panel — not a mainnet launch."

## Fallback if the network is slow

Run everything locally against Anvil:

```bash
anvil --chain-id 80002
cd contracts && forge script script/DeployEscrow.s.sol:DeployEscrow \
  --rpc-url http://127.0.0.1:8545 --broadcast --chain-id 80002
cd .. && node scripts/sync-deployment.mjs 80002 && node scripts/sync-frontend-deployments.mjs
```

Then `node scripts/demo-flow.sh 80002 http://127.0.0.1:8545` prints every step's hash.

## Regenerating the on-chain demo

```bash
bash scripts/demo-flow.sh 80002
```

The script funds two deterministic demo keys with testnet gas, mints mock tokens, runs both paths and
seeds three deals. It prints transaction links at the end.
