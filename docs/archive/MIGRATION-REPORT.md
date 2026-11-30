# Migration Report: PaymentRouter/SubscriptionManager → Single-Chain Escrow Product

**Project:** Stablecoin Merchant Payment Gateway
**Backend:** Node.js 22, TypeScript, Fastify
**Status:** Complete — product converted from a dual-testnet payment-router/subscription-manager product to a single-chain Polygon Amoy non-custodial export-escrow product.

---

## 1. Original Product

- Two-chain product: ADI AB Testnet (99999) and Polygon Amoy (80002)
- Smart contracts: `PaymentRouter.sol`, `SubscriptionManager.sol`, `MockDDSC`
- Backend: payment create/status/refund endpoints, subscription endpoints, analytics summary
- Frontend: payment creation with QR codes, customer checkout, payment history, subscriptions, dashboard with analytics
- Database: `Merchant`, `Payment`, `Subscription`, `WebhookEvent` models

---

## 2. Final Escrow Product

- Single-chain product: Polygon Amoy (80002) only
- Smart contract: `TradeEscrow.sol` (with `MockDDSC` as the 2-decimal USDC mock token)
- Backend: merchant onboarding/login, Privy embedded wallet verification, `GET /api/escrow/:dealId`, escrow webhook intake, health
- Frontend: escrow deal view, settings, login, register, embedded wallet flow
- Database: `Merchant`, `WebhookEvent` models (Payment and Subscription removed)

---

## 3. Contracts Replaced

| Removed | Replaced by |
|---------|-------------|
| `PaymentRouter.sol` | `TradeEscrow.sol` |
| `SubscriptionManager.sol` | (removed — subscriptions are not part of the escrow product) |
| `Deploy.s.sol` (dual-network deploy script) | `DeployEscrow.s.sol` (Polygon Amoy only) |
| `PaymentGateway.t.sol` (test) | `TradeEscrow.t.sol` (test) |
| `broadcast/Deploy.s.sol/80002/*` and `99999/*` receipts | `broadcast/DeployEscrow.s.sol/80002/*` receipts |

---

## 4. Escrow Deploy

- Contract address: `0x61118F2117D09c48cfeA4229972D6fFc21e5fD63`
- Transaction: `0x7a102f2f9a670e359bd40cb38874f91a3f1233e30e39a6276c3a1c951dffb9f4`
- Deployer: `0x81A4d25Ae3f981A67ab6098AA8Ea2b7B821d734E`

---

## 5. Backend Changes

- `backend/src/config/chains.ts` — single `polygon-amoy` chain with `escrowAddress`
- `backend/src/services/chain.ts` — `chainContext` returns `escrow`; `getOnchainDeal` reads `TradeEscrow.getDeal`
- `backend/src/routes/api.ts` — removed payment create/status/refund and subscription routes; added `GET /api/escrow/:dealId` and escrow webhook events; removed `QRCode` import
- `backend/src/index.ts` — health endpoint lists only Polygon Amoy
- `backend/prisma/schema.prisma` — removed `Payment` and `Subscription` models (kept `Merchant`, `WebhookEvent`)
- `backend/test/db.unit.test.ts` — removed payment/subscription tests
- `backend/test/security.test.ts` — rewritten for escrow product
- `backend/test/chains.test.ts` — single-chain
- `backend/test/privy.verify.test.ts` — prisma mocks updated (removed `payment`/`subscription` mocks)

---

## 6. Frontend Changes

- `frontend/lib/config.ts` — single `polygon-amoy` network; exports `ESCROW_ADDRESS`, `ESCROW_DEPLOYED`, `ESCROW_ABI`, `DEPLOYMENTS["polygon-amoy"].escrow`; removed `ROUTER_ABI`, `SUBSCRIPTION_ABI`
- `frontend/lib/escrow.ts` — simplified `dealIdFromLogs` (removed `LogParser` type indirection); unrelated formatting cleanup
- `frontend/lib/types.ts` — `ChainKey = "polygon-amoy"`; removed payment/subscription types
- `frontend/lib/escrow.ts` — escrow TS helpers using `polygon-amoy` only
- `frontend/lib/wallet.ts` — removed `approveUnlimited`, `payPayment`, `readContractPayment`, `readContractSubscription`
- `frontend/lib/ledger.ts` — removed `listPayments`, `recordPayment`, `clearPayments`, `LedgerEntry`
- `frontend/lib/format.ts` — removed `paymentStatusMeta`, `subscriptionStatusMeta`, `paymentStatusFromContract`; added `dealStatusMeta`
- `frontend/lib/validation.ts` — removed `subscriptionSchema`
- Removed pages: `app/pay/[paymentId]`, `app/payments/new`, `app/history`, `app/subscriptions`, `app/api-docs`, `app/dashboard`
- Rewritten: `app/page.tsx` (homepage), `components/Shell.tsx` (nav links), `app/login/page.tsx`, `app/register/page.tsx`
- Updated tests: `test/format.test.ts`, `test/login-page.test.tsx`, `test/privy-login.test.ts`

---

## 7. Docs Rewritten

- `README.md` — single-chain escrow product
- `BUILD-STATUS.md` — single-chain escrow product
- `docs/SUBMISSION.md` — single-chain escrow product
- `docs/NETWORKS.md` — Polygon Amoy only
- `docs/TESTING.md` — escrow acceptance
- `docs/ARCHITECTURE.md` — escrow architecture
- `docs/API.md` — escrow API
- `docs/DEMO.md` — escrow demo
- `docs/DEPLOYMENT.md` — escrow deployment
- `docs/SECURITY.md` — escrow security

---

## 8. Safety / Compliance

- Redeployed `TradeEscrow` from the current source at `0x61118F2117D09c48cfeA4229972D6fFc21e5fD63`, tx `0x7a102f2f9a670e359bd40cb38874f91a3f1233e30e39a6276c3a1c951dffb9f4`, deployer `0x81A4d25Ae3f981A67ab6098AA8Ea2b7B821d734E`. The previous deployment at `0x1774e09397f5f5c258E695c691A309bFf42c906d` was a different (older) contract version whose `openDeal` reverted; the current source compiles a working `openDeal`.
- No new contract deployments beyond the redeployment, no private keys, no RPC URLs were added or modified by this migration.
- No production database was touched.
- No secrets printed in this report or in source.
