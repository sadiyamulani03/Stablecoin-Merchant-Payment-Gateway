# Testing

## Contracts

```bash
cd contracts
forge fmt --check                             # CI runs this; run it before every push
forge build --sizes
forge test
forge test --gas-report
forge coverage --report summary --no-match-coverage "test/|script/"
```

`forge fmt --check` is a hard CI gate: if it prints a diff, run `forge fmt` and commit the result.

Current state (2026-11-30):

- **69 tests pass**, including fuzz tests on amount/bps/fee, two stateful invariants
  (solvency, no double settlement) and a reentrancy attack test.
- `TradeEscrow.sol`: **100% lines, 96.5% statements, 86.3% branches, 100% functions**.
  Uncovered statements are unreachable guards (e.g. a zero treasury, which the constructor forbids).
- `MockDDSC.sol` is test scaffolding, not product code.

What is covered explicitly:

| Area | Tests |
|---|---|
| openDeal | parties distinct, non-zero, amount, deadline bounds, window bound, duplicate salt, reuse after cancel |
| fund | balance delta, wrong role, wrong status, expired, fee-on-transfer rejection |
| ship | evidence stored, role, status, deadline |
| approve | immediate payout, fee, arbiter path, window close, stranger, double call |
| claim / reclaim / cancel | timing, roles, full refund without fee |
| dispute / resolve | bps bounds, pro-rata split, full refund and full payout edges, double resolve |
| timeout | shipped, unresolved dispute, too early, terminal states |
| admin | fee cap, snapshot per deal, treasury redirect, pause blocks only new deals |
| security | reentrancy through a malicious token |

## Backend

```bash
npm test --workspace backend
```

- **38 tests pass with MySQL running** (34 unit/route + 4 integration); the four integration tests
  need `DATABASE_URL` and are skipped without it.

- SIWE: valid signature, replayed nonce, wrong domain, unknown nonce, stale issue time, wrong signer,
  unsupported chain, malformed message.
- Indexer: confirmation lag, cursor resume, reorg rewind, foreign logs ignored.
- Routes: role filtering, chain truth vs indexed fallback, 404/502/400 cases, stats, webhook HMAC
  accept/reject/duplicate/unknown chain, auth gates.
- The four integration tests run against a real MySQL 8 when `DATABASE_URL` is set (they are
  skipped otherwise). Verified with `infra/docker-compose.yml`:

```bash
docker compose -f infra/docker-compose.yml up -d mysql
cd backend
export DATABASE_URL="mysql://gateway:gatewaypassword@127.0.0.1:3306/stablecoin_gateway"
npx prisma migrate deploy
npm test          # 38 passed, 0 skipped
```

## Frontend

```bash
npm test --workspace frontend     # vitest: config, formatting, validation, escrow helpers
npm run typecheck --workspace frontend
npm run lint --workspace frontend
```

## E2E

```bash
cd frontend
npx playwright install chromium
npx playwright test
```

Five Chromium tests: home page, signed-out gate, role dashboard, deal timeline/explorer link, and
create-deal validation. The API is mocked and `window.ethereum` is a stub; signing is not exercised in
the browser (the contract tests and the on-chain demo cover it).

## Live verification

```bash
node scripts/smoke-test.mjs https://api.example.com https://app.example.com
bash scripts/demo-flow.sh 80002
```

## Pre-push checklist

Run what CI runs, in this order, before pushing:

```bash
cd contracts && forge fmt --check && forge build --sizes && forge test && cd ..
npm run typecheck && npm run lint && npm test && npm run build
cd frontend && npx playwright test
```

## CI

`.github/workflows/ci.yml` runs: `forge build --sizes`, `forge test`, `forge coverage`, `forge fmt
--check`, Slither (fail on high), typecheck, lint, vitest, `npm audit --audit-level=high`, Next build
and the Playwright suite.
