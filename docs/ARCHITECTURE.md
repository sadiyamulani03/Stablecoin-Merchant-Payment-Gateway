# Architecture

## System

```mermaid
flowchart LR
  subgraph Browser
    UI[Next.js 16 app<br/>dashboard · wizard · deal page]
    W[Injected wallet<br/>MetaMask / EIP-1193]
  end

  subgraph Server
    API[Fastify API<br/>no private key]
    IDX[Event indexer<br/>confirmations + reorg rewind]
    DB[(MySQL<br/>Deal · DealEvent · SiweNonce)]
  end

  subgraph Chain
    ESC[TradeEscrow]
    TOK[mDDSC ERC-20]
  end

  UI -- "SIWE nonce / verify<br/>deals, stats (cookie)" --> API
  UI -- "read + sign" --> W
  W -- "fund, ship, approve, dispute" --> ESC
  API -- "getDeal (truth)" --> ESC
  IDX -- "getLogs + getDeal" --> ESC
  IDX -- "upsert cursor/events" --> DB
  API -- "read indexed state" --> DB
  ESC -- "transferFrom / transfer" --> TOK
```

The browser does all signing. The API is a read-only observer plus an indexer; it holds no key and
cannot move funds. On-chain calls are the source of truth; the index is a cache that also gives the
timeline. `GET /api/deals/:dealId` returns the chain state and marks the response `stale: true` if it
had to fall back to the index during an RPC outage.

## Deal state machine

```mermaid
stateDiagram-v2
  [*] --> Unfunded: openDeal(exporter, importer, arbiter,<br/>amount, deadline, window, salt)
  Unfunded --> Funded: fund() by importer<br/>(balance delta checked)
  Unfunded --> Cancelled: cancelUnfunded()<br/>by exporter or importer
  Funded --> Shipped: markShipped(evidenceHash)<br/>before deadline
  Funded --> Settled: reclaimIfNotShipped()<br/>after deadline (full refund, no fee)
  Shipped --> Settled: approve() by importer/arbiter<br/>immediate payout minus fee
  Shipped --> Disputed: dispute() by any party<br/>inside dispute window
  Shipped --> Settled: claimAfterDeadline() by exporter<br/>or resolveTimeout() by anyone
  Disputed --> Settled: resolve(bps) by arbiter<br/>pro-rata split, immediate
  Disputed --> Settled: resolveTimeout() after<br/>deadline + 2×window
  Settled --> [*]
  Cancelled --> [*]
```

Every terminal transition zeroes `amount` before transferring, so a second settlement cannot pay
twice. `_settle` is `nonReentrant`.

## Money split

For a gross amount `A`, importer share `bps`, and snapshotted fee `f`:

```
grossExporter = A × (10000 − bps) / 10000     (floor)
grossImporter = A − grossExporter             (exact remainder → no dust)
fee           = grossExporter × f / 10000     (floor)
exporter gets grossExporter − fee
importer gets grossImporter
treasury gets fee
```

`fee` is only ever taken from the exporter's share, and `previewSettlement(amount, bps, fee, chargeFee=false)`
returns the whole amount to the importer for a refund.

## Indexer

- Polls `queryFilter("*")` from the persisted cursor to `head − confirmations` (default 5).
- Stores the last processed block **hash**; if the hash at that height changes, it deletes events at
  or above that block and rewinds — reorg-safe.
- Event IDs are `txHash-logIndex`, so replay after a restart is idempotent (upsert).
- After each batch it re-reads `getDeal` at the confirmed block for every touched deal and upserts the
  denormalised `Deal` row.
- `IndexerCursor` makes restarts resume rather than rescan.

## Backend

| Area | Implementation |
|---|---|
| Chain config | `backend/src/config/chains.ts` reads `deployments/<chainId>.json`; allowlist only |
| Reads | `services/chain.ts` (`provider`, `getDeal`, token decimals cached per address) |
| Auth | `services/siwe.ts`: EIP-4361 parse, domain binding, chain allowlist, ±10 min issue window, single-use DB nonce |
| Session | JWT in `gateway_session` httpOnly cookie, 12 h, Secure in production, SameSite=Lax |
| Validation | zod on every body/query/params |
| Hardening | helmet, CORS allowlist, global + per-route rate limits, redacted logs, 256 KiB body cap |
| Webhooks | HMAC-SHA256 timing-safe compare + unique event id (P2002 → idempotent 200) |

## Frontend

| Route | Purpose |
|---|---|
| `/` | Product overview and deployment link |
| `/login` | Connect wallet → sign EIP-4361 message → cookie session |
| `/register` | Business profile for the signed-in wallet (no password) |
| `/escrow` | Role tabs (exporter/importer/arbiter), stats, faucet, next action per deal |
| `/escrow/new` | Validated wizard; creates the deal and shows a share link + QR for the importer |
| `/escrow/[dealId]` | Countdowns, timeline, evidence hash, Etherscan links, role-gated actions |
| `/settings` | Profile, session details, chain deployments |

Actions are encoded with `describeContractError`, which decodes the contract's custom errors into
human text instead of MetaMask's `execution reverted`.

## Deployment data flow

```
contracts script ──▶ contracts/broadcast/.../run-latest.json
                            │
                            ▼
              scripts/sync-deployment.mjs
                            │
                            ▼
                 deployments/<chainId>.json  (canonical)
                    │                    │
                    ▼                    ▼
   backend/src/config/chains.ts   scripts/sync-frontend-deployments.mjs
                                         │
                                         ▼
                              frontend/lib/deployments.json
```
