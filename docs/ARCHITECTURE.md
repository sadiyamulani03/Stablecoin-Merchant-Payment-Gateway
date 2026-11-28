# Architecture

## System Overview

The Stablecoin Merchant Payment Gateway is a single-chain escrow product on Polygon Amoy, built as a full-stack application with three layers: smart contracts, backend API, and frontend application.

## Component Diagram

```
┌─────────────────────────────────────────────────────────────────────────┐
│                           FRONTEND LAYER                                │
│  (Next.js 16 App Router, React, ethers.js v6)                           │
│                                                                         │
│  /              Merchant landing page (escrow product)                  │
│  /register      Merchant onboarding                                     │
│  /login         Merchant authentication + embedded wallet               │
│  /escrow        Open and manage escrow deals                            │
│  /settings      Merchant configuration                                  │
│  /api-docs      API documentation                                       │
└─────────────────────────────────────────────────────────────────────────┘
                              │ HTTPS/JSON
                              ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                           BACKEND LAYER                                 │
│  (Fastify, TypeScript, ethers.js v6, MySQL 8 + Prisma ORM)               │
│                                                                         │
│  Authentication:  JWT via @fastify/jwt                                  │
│  Embedded wallet: Privy (Google sign-in → embedded Polygon Amoy wallet) │
│  Validation:      Zod schemas                                           │
│  Database:        MySQL 8 (Prisma) (Merchant, WebhookEvent)            │
│  Blockchain:      ethers.js v6 (JsonRpcProvider, Wallet, Contract)     │
│                                                                         │
│  Routes:                                                                    │
│  POST /api/merchants/onboard    - Register merchant + JWT              │
│  POST /api/auth/login           - Merchant login + JWT                 │
│  POST /api/auth/privy/verify    - Verify Privy embedded wallet (auth)  │
│  GET  /api/merchants/:id        - Merchant profile (auth)              │
│  GET  /api/escrow/:dealId       - Get on-chain deal status (auth)      │
│  POST /api/webhooks/chain       - HMAC-authenticated escrow webhook     │
│  GET  /health                   - Health check                         │
└─────────────────────────────────────────────────────────────────────────┘
                              │ JSON-RPC / HTTP
                              ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                           BLOCKCHAIN LAYER                              │
│  Polygon Amoy (80002)                                                       │
│  ─────────────────────                                                     │
│  MockDDSC (USDC, 2 decimals)                                                │
│  TradeEscrow                                                                    │
└─────────────────────────────────────────────────────────────────────────┘
```

## Data Flow

### Deal Opening

1. Merchant authenticates via JWT
2. Frontend reads `GET /api/escrow/:dealId` (authenticated) or opens a deal via the contract
3. Backend returns the on-chain deal view: exporter, importer, arbiter, amount, deadlines, status
4. Status is always verified against the TradeEscrow contract via RPC

### Deal Funding

1. Customer (importer) connects an EVM wallet
2. Customer approves mDDSC spending to TradeEscrow
3. Customer calls `fund(bytes32 dealId)` on-chain
4. Transaction is mined on Polygon Amoy
5. Frontend polls `GET /api/escrow/:dealId` for updated status
6. Backend verifies status independently from the contract

### Deal Lifecycle

- `openDeal` — exporter opens a deal with importer, amount, export deadline, dispute window, arbiter
- `fund` — importer funds the deal
- `markShipped` — exporter marks the deal shipped with an evidence hash
- `approve` — either party approves the deal
- `claimAfterDeadline` — either party claims after the export deadline
- `reclaimIfNotShipped` — importer reclaims if not shipped
- `cancelUnfunded` — cancel a deal that was never funded
- `dispute` — either party disputes a shipped deal
- `signResolution` / `resolveTimeout` — arbiter resolves a disputed deal
- `stake` / `unstake` — arbiter stakes and unstakes

## Database Schema

### Merchant
- name, tradeLicense, emirate, category, settlementPreference
- walletAddress, email (unique), passwordHash (bcrypt)
- status (pending_kyc, testnet_active, suspended)
- timestamps

### WebhookEvent
- eventId (unique), payloadHash
- timestamps

## Security Architecture

- JWT authentication for all merchant mutation endpoints
- Merchant ID ownership verification on all merchant-scoped resources
- Privy embedded wallet verification ties the Google sign-in identity to the on-chain wallet
- Webhook HMAC-SHA256 with timing-safe comparison
- Webhook replay protection via unique eventId persistence
- On-chain verification: deal status never set from frontend claims
- Contract-level: Ownable access control, ReentrancyGuard, CEI pattern
