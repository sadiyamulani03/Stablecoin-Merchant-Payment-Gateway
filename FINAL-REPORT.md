# Final report — Stablecoin Merchant Payment Gateway

Date: 2026-11-30 · Network: **Polygon Amoy (80002)**, Sepolia allowlisted but not deployed.

## Acceptance checklist

| # | Requirement | Status | Evidence |
|---|---|---|---|
| 1 | All tests and CI green | **Met locally**; CI authored, not executed on a remote | `forge test` 69 pass · backend 38 pass including the MySQL integration tests · frontend vitest 35 pass · Playwright 5 pass · both typechecks and lint clean, `next build` green · both Docker images build and run. `.github/workflows/ci.yml` runs all of it; no GitHub run was possible from this machine. |
| 2 | Contracts verified on Amoy Polygonscan | **Not met** | Verified on **Sourcify** instead: `exact_match` for creation and runtime, 2026-11-30. Polygonscan verification requires an API key that was not available. Finish with: `forge verify-contract 0x5FCeCa6BF91E6b6db9c5F6602C1019132ac6e0aA src/TradeEscrow.sol:TradeEscrow --chain 80002 --verifier etherscan --verifier-url https://api.etherscan.io/v2/api --etherscan-api-key <KEY> --constructor-args $(cast abi-encode "constructor(address,address,uint16)" 0x06289D9c452369abcb9bc1b5D6Adf80982C5679C 0x81A4d25Ae3f981A67ab6098AA8Ea2b7B821d734E 100)` |
| 3 | Coverage ≥ 95% on the escrow | **Met** | `TradeEscrow.sol`: **100% lines (135/135), 96.48% statements, 86.27% branches, 100% functions**. Remaining branches are constructor/dead guards. |
| 4 | Zero unexplained Slither findings | **Not verified** | Slither is wired into CI (`fail-on: high`) but could not run here (no Python toolchain). Manual review is documented in `docs/SECURITY.md`; no finding is recorded as unexplained. Treat this as unverified, not clean. |
| 5 | README matches the code | **Met** | Addresses, roles, flows, API table and commands were written from the deployed code and re-checked against `backend/src/routes/api.ts`, `contracts/src/TradeEscrow.sol` and `deployments/80002.json`. |
| 6 | No chain assumptions hardcoded outside the chain config module | **Met** | Chain metadata lives only in `backend/src/config/chains.ts`, `frontend/lib/config.ts` and `deployments/*.json`. The contract takes no chain id; the deploy script takes `--chain-id`; the demo script takes chain and RPC as arguments (default 80002). |
| 7 | No localStorage JWT | **Met** | Session is a JWT in the httpOnly `gateway_session` cookie. `localStorage` is not read or written anywhere in `frontend/app`, `frontend/components` or `frontend/lib`. |
| 8 | No unused constants | **Met** | Removed `TASKS_LIMIT`; fee cap is `MAX_FEE_BPS = 500` and is used; staking and its constants are gone; unused wallet packages, i18n files and the x402 stub were deleted. |
| 9 | Happy and dispute paths demoed on testnet with links | **Met** | Both paths executed on Amoy with real transactions; links in `docs/DEMO.md` and below. |
| 10 | Fresh clone runs locally in under 10 minutes following the README | **Not measured end-to-end** | Each documented command was run and passed (install, migrate deploy on a fresh MySQL 8 database, builds, tests, both containers). A clean-clone timing was not performed; the first `npm install` and image pulls are the slowest steps. |

## What changed

### Phase 1 — Chain

- Deployment files are the single source of truth: `deployments/80002.json` and an empty
  `deployments/11155111.json`; `scripts/sync-deployment.mjs` writes them from the broadcast receipt,
  `scripts/sync-frontend-deployments.mjs` feeds the frontend.
- Backend and frontend allowlists are config-driven. Removed the Amoy-only gate and every hardcoded
  address outside `deployments/`.

### Phase 2 — Contract

`TradeEscrow.sol` rewritten: immediate payout on approval; pro-rata `resolutionBps` settlement with
the remainder going to the importer (no dust); fee snapshotted at `openDeal`, capped at 500 bps and
charged only to the exporter payout; `evidenceHash` stored and emitted; salted deal ids; party,
amount, deadline and window validation; staking removed; `Pausable` that blocks only `openDeal`;
fee-on-transfer rejection by balance delta; events on every state change; reentrancy guard.
69 Foundry tests including fuzz, two invariants and a reentrancy attack. Gas: `forge test --gas-report`.

### Phase 3 — Backend

Fastify + ethers v6 + Prisma/MySQL. Event indexer with confirmation lag, persisted cursor, block-hash
reorg rewind and idempotent upserts. `GET /api/deals`, `/api/deals/:id` (chain truth + timeline),
`/api/stats`, `/api/chains`. SIWE with single-use nonces and domain binding, JWT in an httpOnly
SameSite cookie. zod everywhere, helmet, CORS allowlist, rate limits, structured redacted logs,
`/health`, `/ready`, boot-time env validation, HMAC webhooks with replay protection. No private key.

### Phase 4 — Frontend

Removed `/subscriptions`, AppKit/Reown, the x402 stub, unused i18n files and eight unused packages.
Role-aware dashboard, validated create wizard with share link + QR, deal detail with countdowns,
timeline, evidence hash and explorer links, decoded revert messages, toasts, faucet, wrong-network
prompt, responsive and keyboard-accessible states.

### Phase 5 — Demo and E2E

`contracts/script/DemoFlow.s.sol` plus `scripts/demo-flow.sh` run the happy and dispute paths and seed
three deals in different states. Playwright covers home, signed-out gate, dashboard, detail and
create-deal validation with a mocked wallet and API.

### Phase 6 — DevOps

CI (forge build/test/coverage/fmt, Slither, typecheck, lint, vitest, audit, Playwright), Dockerfiles
for both services, `render.yaml`, `scripts/smoke-test.mjs`.

### Phase 7 — Docs

Rewritten `README.md`, `docs/ARCHITECTURE.md` (Mermaid system + state machine), `docs/SECURITY.md`
with threat model, `docs/KNOWN-LIMITATIONS.md`, `docs/DEMO.md`, `docs/PITCH.md`, `docs/DEPLOYMENT.md`,
`docs/NETWORKS.md`, `docs/API.md`, `docs/TESTING.md`. `MIGRATION-REPORT.md` and `BUILD-STATUS.md`
moved to `docs/archive/`; stale `docs/SUBMISSION.md` deleted; env templates rewritten without
secrets or obsolete addresses.

## Deployment (Polygon Amoy, 80002)

| Item | Value |
|---|---|
| TradeEscrow | `0x5FCeCa6BF91E6b6db9c5F6602C1019132ac6e0aA` |
| mDDSC | `0x06289D9c452369abcb9bc1b5D6Adf80982C5679C` |
| Deploy tx | `0x67aefda6fbb5b8f3a170628a957b90756e400f24ff413ca2fb6ebf72463d2900` |
| Block | 54206500 |
| Deployer / treasury | `0x81A4d25Ae3f981A67ab6098AA8Ea2b7B821d734E` |
| Fee | 100 bps (cap 500) |
| Verification | Sourcify exact match |

## Live demo transactions

Happy path — deal `0xdf84e2dac22c87108aa5be088adaa213e0113d822c100db339579eff4a374216`
(1,000 mDDSC: exporter 990, fee 10):

- open `0x0b5c17bd883283ff15756f4c3649ceb051320e32924e2705f84de0a2f089fa45`
- fund `0x2712aadf1a2bf7b4a2eca33ca1f764824612197267f54ba90625ec156bf566e5`
- ship `0xa7931bb946c3420d42e7f9e421fe43c989868cf34ec1f7c54d02fb8c308cdde6`
- approve `0x0af4e302f4cff2f49d0f810b2665bf559708090aa747eb88d028d51442b1ae98`

Dispute path — deal `0x20a7ee1b5d66342cd52dea15a43bcc7581940dae74e75e799f58b57c73604e8d`
(1,000 mDDSC split 4,000 bps to the importer: exporter 594, importer 400, fee 6):

- open `0xf6266189fd3bbbfa45b617482d6e95c8ca13d678921b11f371f8877ab85a9aa3`
- fund `0x625ccb6439a9cbcf1073aa551b3832ec4caaa0269030eee36ba5da0bea15a2be`
- ship `0xd8ac17e494b9857a8f44d9deeb62f57d3054b91364401bfdc1e40e4ffc7e1f13`
- dispute `0x02a8230fa119f97249cb3bfaa3a08681ee2c01d4aadc14a1db5036471aa2e0c2`
- resolve `0x5cd4c12c8cb165eed408789a0c94523bec9d1aab76e993a9c9035968327e96e6`

Seeded deals:

- unfunded `0xea20ba551ece01098afa403e0c061d612c9d416e963fdfdf474ed38976101f83`
- funded `0xbe8e12024ef638eb28ef230825fda181e566ff82c78bbd77fc6e4ad485a3d91d`
- shipped `0x4ce5e8ab1fcc94ee50cb11a753c3b7a7fe701abba66ea48027d82a8c8a11a415`

Explorer: prefix every hash with `https://amoy.polygonscan.com/tx/` or `/address/`.

## Checks actually run

| Check | Result |
|---|---|
| `forge test` | 69 passed |
| `forge coverage` | TradeEscrow 100% lines / 96.48% statements / 86.27% branches / 100% functions |
| Backend `npm test` (MySQL 8 container) | 38 passed, 0 skipped |
| Backend `npm run typecheck`, `npm run lint` | clean |
| Frontend `npm run typecheck`, `npm run lint`, `next build` | clean |
| Frontend `vitest run` | 35 passed |
| `npx playwright test` | 5 passed |
| `node scripts/smoke-test.mjs` | script present; not run against a deployed API |
| Slither | not run (no toolchain) |
| Polygonscan verification | not attempted (no API key) |
| Docker builds | both built; API `/health` 200 with DB connected, web served 200 with the app title |
| `render.yaml` deploy | not run |
| MySQL migrations | `prisma migrate deploy` applied the init migration to an empty MySQL 8 container |

## Known gaps before a real launch

1. Mainnet-grade audit; Slither and a second manual review with findings written into
   `docs/SECURITY.md`.
2. Polygonscan (or Etherscan) source verification as an alternative to Sourcify.
3. Real regulated stablecoin, fiat rails, KYC/AML and a licensed corridor partner.
4. 2-of-3 staked arbiters with an appeal window, replacing the single arbiter.
5. Multi-RPC failover and a dedicated indexer worker.
6. Full browser sign-in against a live API with a real wallet (the on-chain demo and unit tests cover
   the contract; the E2E suite mocks the wallet and API).
