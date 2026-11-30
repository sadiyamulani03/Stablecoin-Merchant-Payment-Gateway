# MizanPay — Stablecoin Merchant Payment Gateway

Non-custodial export escrow for cross-border trade. An exporter and importer agree on terms, the
importer locks a stablecoin in `TradeEscrow`, the exporter ships, and approval releases the money
immediately. If the importer stays silent, the exporter claims after the deadline. If the deal is
disputed, a neutral arbiter splits the escrow pro-rata.

**Live contracts (Polygon Amoy, chain 80002):**

| Contract | Address |
|---|---|
| TradeEscrow | [`0x5FCeCa6BF91E6b6db9c5F6602C1019132ac6e0aA`](https://amoy.polygonscan.com/address/0x5FCeCa6BF91E6b6db9c5F6602C1019132ac6e0aA) |
| mDDSC (mock token, 2 decimals) | [`0x06289D9c452369abcb9bc1b5D6Adf80982C5679C`](https://amoy.polygonscan.com/address/0x06289D9c452369abcb9bc1b5D6Adf80982C5679C) |

Sources verified on Sourcify (`exact_match`, 2026-11-30). This is a **testnet demo**: mDDSC is a mock
token with no value, and the contracts are unaudited.

## Why

An exporter shipping goods to a new importer has two bad options: trust the buyer and hope, or use a
custodian that holds the money and charges for the privilege. This project replaces the custodian with
a contract whose rules are visible before anyone signs:

- the importer's money cannot be moved by the platform;
- the exporter is paid the moment the importer approves;
- silence has a deadline, not an argument;
- a dispute has a named arbiter and an explicit split, not a support ticket.

## How it works

```
exporter opens ──▶ importer funds ──▶ exporter ships ──▶ importer approves ──▶ paid
                                        │                      │
                                        │                      └─ paid immediately (minus fee)
                                        ├─ deadline passes, nothing shipped ──▶ importer refunded
                                        └─ dispute ──▶ arbiter resolves 0–10000 bps ──▶ split
```

| Status | Meaning | Who can move it forward |
|---|---|---|
| `Unfunded` | Terms agreed, no money yet | Importer funds; either party cancels |
| `Funded` | Money is in escrow | Exporter ships; importer reclaims after the deadline |
| `Shipped` | Evidence hash recorded | Importer/arbiter approves; any party disputes; exporter claims after the window |
| `Disputed` | Arbiter decides | Arbiter resolves immediately; anyone triggers the timeout backstop |
| `Settled` / `Cancelled` | Terminal | — |

Full diagrams: [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

## Repository

```
contracts/        Solidity 0.8.28 (Foundry): TradeEscrow, MockDDSC, tests, deploy + demo scripts
backend/          Fastify + TypeScript + ethers v6 + Prisma/MySQL: event indexer, reads, SIWE auth
frontend/         Next.js 16 App Router: dashboard, deal wizard, detail page, wallet sessions
deployments/      Single source of truth: <chainId>.json (addresses, block, tx hash)
docs/             Architecture, security, demo script, pitch, limitations, deployment
scripts/          Deployment sync, frontend sync, demo flow, smoke test
```

The backend **never holds a private key** and never signs. It reads the chain and indexes events.

## Quickstart (under 10 minutes)

Requirements: Node 22+, Foundry, Docker (for MySQL).

```bash
npm install
cp .env.example .env                 # fill DATABASE_URL, JWT_SECRET, WEBHOOK_SECRET
cp backend/.env.example backend/.env # optional: backend reads ../.env by default
cp frontend/.env.example frontend/.env.local

docker compose -f infra/docker-compose.yml up -d mysql
npm run build --workspace backend && npm run build --workspace frontend

cd backend && npx prisma migrate deploy && cd ..
npm run dev --workspace backend      # http://localhost:4000
npm run dev --workspace frontend     # http://localhost:3000
```

Open http://localhost:3000, click **Sign in**, connect MetaMask on Polygon Amoy, and sign the message.
Use the faucet button on the dashboard to mint 1,000 mDDSC.

No `.env` yet? `DATABASE_URL` can be omitted: the API starts, `/health` reports the database as
disconnected, and database routes return `503` until it is configured.

## Contract

`contracts/src/TradeEscrow.sol`

- Deterministic `dealId = keccak256(chainId, escrow, exporter, importer, amount, deadline, window, arbiter, salt)`.
  The salt means identical terms can be reused and a cancelled deal never burns them.
- `approve()` pays the exporter **immediately**; the importer only waits for the deadline when it is silent.
- Disputes split by `resolutionBps`: importer gets the remainder, exporter gets
  `amount × (10000 − bps) / 10000`, so no dust is stranded.
- The fee is snapshotted at `openDeal`, capped by `MAX_FEE_BPS = 500`, and only ever taken from the
  exporter's payout. Refunds are fee-free.
- `evidenceHash` is stored and emitted; every state change emits an event.
- Pausing blocks only **new** deals; existing deals stay settleable.
- Fee-on-transfer tokens are rejected by checking the balance delta on `fund`.
- Staking was removed rather than shipped as a bond that never slashes.

Run the tests:

```bash
cd contracts
forge fmt --check                            # CI gate: run `forge fmt` if it prints a diff
forge test                                  # 69 tests incl. fuzz, invariants, reentrancy
forge coverage --report summary              # 100% lines / 96.5% statements / 100% funcs on TradeEscrow
forge test --gas-report
```

## Deploying

Deployment data lives in `deployments/<chainId>.json`. The backend, frontend build and docs all read it.

```bash
cd contracts
PRIVATE_KEY=$DEPLOYER_KEY TOKEN_ADDRESS=0x... TREASURY_ADDRESS=0x... FEE_BPS=100 \
  forge script script/DeployEscrow.s.sol:DeployEscrow \
  --rpc-url https://polygon-amoy-bor-rpc.publicnode.com --broadcast --chain-id 80002

cd .. && node scripts/sync-deployment.mjs 80002   # writes deployments/80002.json
node scripts/sync-frontend-deployments.mjs        # copies it into the frontend build
```

Verification (no API key needed):

```bash
forge verify-contract <escrow> src/TradeEscrow.sol:TradeEscrow \
  --chain 80002 --verifier sourcify --verifier-url https://sourcify.dev/server \
  --constructor-args $(cast abi-encode "constructor(address,address,uint16)" <token> <treasury> 100)
```

Testnet RPC note: `polygon-amoy-bor-rpc.publicnode.com` works; `polygon-amoy.drpc.org` times out
under load and `rpc-amoy.polygon.technology` did not resolve during this build.

## Chains

Polygon Amoy (80002) is deployed and primary. Ethereum Sepolia (11155111) is in the allowlist with an
empty deployment file, so switching chains is a config change, not a code change. No chain id,
explorer or address is hardcoded outside `backend/src/config/chains.ts`, `frontend/lib/config.ts`
and `deployments/*.json`.

## API

| Method | Path | Purpose |
|---|---|---|
| GET | `/health`, `/ready` | Liveness and readiness (DB + default chain) |
| GET | `/api/chains` | Allowlist with deployment addresses |
| POST | `/api/auth/nonce` | SIWE nonce (5-minute expiry, single use) |
| POST | `/api/auth/verify` | Verify signature, set httpOnly session cookie |
| POST | `/api/auth/logout` | Clear the cookie |
| GET | `/api/auth/me` | Current wallet session |
| POST | `/api/merchants/onboard` | Business profile for the signed-in wallet |
| GET | `/api/deals?wallet=&role=` | Indexed deals by role |
| GET | `/api/deals/:dealId` | On-chain truth + indexed timeline |
| GET | `/api/stats` | Counts, locked and settled volume |
| POST | `/api/webhooks/chain` | HMAC-signed events with replay protection |

Sessions are a JWT in an **httpOnly, SameSite=Lax cookie** (Secure in production). Nothing
auth-related is stored in localStorage. The token is never exposed to client JavaScript.

## Demo

Both paths were executed on Amoy; see [`docs/DEMO.md`](docs/DEMO.md) for the 3-minute script and links,
and [`docs/PITCH.md`](docs/PITCH.md) for the commercial story.

## Documentation

- [Architecture](docs/ARCHITECTURE.md) — system and state machine (Mermaid)
- [Security](docs/SECURITY.md) — threat model, invariants, audit status
- [Known limitations](docs/KNOWN-LIMITATIONS.md) — what this is not
- [Demo](docs/DEMO.md) — faculty demo script with live links
- [Pitch](docs/PITCH.md) — problem, wedge, fee model, roadmap
- [Deployment](docs/DEPLOYMENT.md) — local, Render, Vercel, Docker
- [Networks](docs/NETWORKS.md) · [API](docs/API.md) · [Testing](docs/TESTING.md)
- [Archive](docs/archive/) — migration report and the original build status

## License

MIT
