# Security

## Trust model

| Actor | Can do | Cannot do |
|---|---|---|
| Exporter | Open deals, ship, claim after the window, dispute | Move the importer's funds before approval/settlement |
| Importer | Fund, approve, reclaim after a missed deadline, dispute | Take the money back after shipping without the arbiter |
| Arbiter | Approve, dispute, resolve with a 0–10000 bps split | Move funds outside `resolve`'s split |
| Contract owner | Pause **new** deals, set the fee up to 5%, set the treasury | Touch, freeze or re-settle an existing deal; withdraw user funds |
| Backend | Read chain state, index events, issue sessions | Sign transactions, hold a key, move funds |

There is **no owner function that moves user money**. The owner can only affect future deals
(fee/treasury are snapshotted per deal) and stop new deal creation while paused.

## Invariants

Proven by `contracts/test/TradeEscrow.t.sol`:

1. **Solvency** — the escrow's token balance always equals the sum of the `amount` of every
   Funded/Shipped/Disputed deal (stateful invariant, 64 runs × 32 depth by default).
2. **No double settlement** — a settled deal has `amount == 0`; `_settle` reverts on terminal
   states; `nonReentrant` covers token callbacks.
3. **No dust** — `exporterAmount + importerAmount + feeAmount == amount` for all fuzzed amounts,
   bps and fees (512 fuzz runs).
4. **Fee cap** — `fee × 10000 ≤ amount × 500` for every amount.
5. **Refunds are fee-free** — `reclaimIfNotShipped` returns the full amount.
6. **Fee-on-transfer rejected** — `fund` compares the balance delta with the deal amount.
7. **Reentrancy** — a token that calls `approve` during the payout causes the whole settlement to
   revert (test with `ReenteringToken`).

## Threat model

| Threat | Mitigation | Residual risk |
|---|---|---|
| Impersonation of a merchant | SIWE signature, domain binding, chain allowlist, single-use nonce, ±10 min issue window | A phished signature can still authenticate; the message is gas-free and cannot move funds |
| Session theft via XSS | JWT only in httpOnly cookie; no localStorage; helmet; React escaping | A compromised dependency in the browser could still act as the user |
| CSRF | SameSite=Lax cookie; mutations are JSON POSTs; CORS allowlist | Same-site subdomain attacks remain possible; deploy the API and app on controlled domains |
| Replay of a signed login | Nonce consumed with a conditional `updateMany` (single use) | — |
| Replay of webhooks | HMAC-SHA256 timing-safe compare + unique `eventId` | Secret rotation requires a redeploy |
| Forged deal state from the client | The UI never asserts state; `GET /api/deals/:id` reads `getDeal` | — |
| RPC outage or lying RPC | Confirmation lag, reorg hash check, on-chain reads for status | A malicious RPC could withhold data; use a provider you trust |
| Reorg double-count | Block-hash rewind deletes orphaned events and rescans | Reorgs deeper than the confirmation window are not handled specially |
| Griefing by never shipping | Importer refunds after the deadline | Exporter loses time, not money |
| Griefing by never approving | Exporter claims after deadline + window | Delay only |
| Fee-on-transfer / rebasing token | Balance-delta check on funding | Outbound transfers of such a token would also be short; not supported |
| Owner key compromise | Fee capped, treasury change affects only new deals, pause only blocks new deals | Owner can still grief new business and redirect future fees |
| Backend key compromise | There is no key | — |
| Malicious arbiter | Arbitration is explicit in the terms and visible before funding | A single arbiter can favour one side; see limitations |
| Address poisoning / wrong recipient | Roles are fixed at `openDeal` and hashed into `dealId`; the UI shows full addresses and explorer links | Users can still copy the wrong address |

## Static analysis

- **Slither**: configured in CI (`.github/workflows/ci.yml`, `fail-on: high`). It could not be run in
  this build environment because no Python/Slither toolchain was installed; this is reported as an
  unverified check, not as a clean result.
- **Manual review** focused on: state transitions (every branch tested), arithmetic (uint256
  intermediates, explicit uint96 casts bounded by the input type), external calls (SafeERC20,
  checks-effects-interactions, `nonReentrant`), access control (role checks per function, owner
  surface limited to pause/fee/treasury), and signature handling.
- **No unexplained findings** are recorded in this repository. Any future Slither finding must be
  fixed or justified in this file before merging.

## Contract addresses are public data

Addresses, transaction hashes and deployment blocks live in `deployments/<chainId>.json` and are
committed deliberately. No private key, seed phrase, RPC URL with an embedded API key, database URL
or JWT secret is stored in the repository. `.env*` files are git-ignored except the `*.example`
templates, which contain placeholders only.

## Demo keys

`contracts/script/DemoFlow.s.sol` derives two deterministic testnet keys from public strings. Anyone
can derive them; they hold only testnet gas and mock tokens and must never be funded with anything of
value.

## Reporting

This is a testnet prototype without a bug bounty. Open an issue with reproduction steps; do not test
against a deployment holding other people's funds.
