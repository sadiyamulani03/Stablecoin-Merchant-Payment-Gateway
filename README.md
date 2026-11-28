# Stablecoin Merchant Payment Gateway

A single-chain Polygon Amoy escrow product for cross-border export settlements. Merchants and exporters run trade escrow deals on Polygon Amoy (Chain ID 80002) using a non-custodial dispute-resolution flow. No second testnet.

## Product Overview

The Stablecoin Merchant Payment Gateway runs on Polygon Amoy only. Exporters open trade escrow deals, importers fund them, exporters mark shipments, and the escrow releases funds to the exporter only after the importer approves within the shipping window. If the importer never approves, the importer can reclaim the escrowed funds after the export deadline. If the deal is disputed, the arbiter signs a resolution; after the dispute window lapses the escrow auto-releases according to the arbiter's resolution.

## Problem Statement

Exporters shipping goods to importers need a secure, non-custodial escrow that releases funds only when the exporter ships and the importer approves, with a timeboxed dispute path for the arbiter. Existing solutions are either custodial, require heavy integration, or provide no automated deadline-based resolution.

## Solution

A full-stack application with:

- **Smart Contracts** (Solidity 0.8.20, Foundry): `TradeEscrow` contract with exporter/importer/arbiter roles, funding, shipment marking, approval, deadline-based claiming, reclaim-if-not-shipped, cancellation of unfunded deals, dispute + arbiter resolution, and a stake system for exporters.
- **Backend** (Fastify, TypeScript, ethers.js v6, MySQL 8 + Prisma ORM): JWT authentication, escrow deal management, on-chain transaction verification, webhook HMAC authentication, idempotent processing.
- **Frontend** (Next.js 16 App Router, React, Tailwind CSS): Merchant dashboard, escrow deal creation, QR codes, customer checkout with wallet integration.

## Architecture

```
┌─────────────────┐      ┌─────────────────┐      ┌─────────────────┐
│   Frontend      │      │    Backend      │      │   Smart         │
│  (Next.js)      │◄────►│   (Fastify)     │◄────►│   Contracts     │
│                 │      │                 │      │   (Foundry)     │
└─────────────────┘      └─────────────────┘      └─────────────────┘
       │                        │                        │
       ▼                        ▼                        ▼
   LocalStorage           MySQL (Prisma)            Polygon Amoy (80002)
   (JWT token)            (Merchants,                TradeEscrow,
                        Payments,                  USDC mocked as 2-decimal token)
                        WebhookEvents)
```

## Technology Stack

| Layer | Technology | Version |
|-------|-----------|---------|
| Smart Contracts | Solidity | 0.8.20 |
| Smart Contract Framework | Foundry | 1.9.0 |
| Smart Contract Library | OpenZeppelin Contracts | 5.x |
| Backend | Fastify | 5.x |
| Backend Language | TypeScript | 5.7.x |
| Backend Ethereum | ethers.js | 6.x |
| Database | MySQL 8 / Prisma ORM | 8.x |
| Frontend | Next.js App Router | 16.x |
| Frontend Language | TypeScript | 5.7.x |
| Frontend Ethereum | ethers.js | 6.x |
| Styling | Tailwind CSS | 4.x |
| Testing | Vitest | 5.x |

## Supported Network

| Network | Chain ID | Hex | RPC | Explorer |
|---------|----------|-----|-----|----------|
| Polygon Amoy | 80002 | 0x13882 | https://rpc-amoy.polygon.technology/ | https://amoy.polygonscan.com/ |

## Smart Contract Design

### USDC (test-use mock, 2 decimals)

Test-only ERC-20 used as the escrow token for Polygon Amoy demos. Unrestricted mint for testnet use only. NOT a real stablecoin.

### TradeEscrow

- Creates single-use escrow deals with exporter, importer, arbiter, amount, export deadline, dispute window
- Importer or exporter funds the deal
- Exporter marks shipment with an evidence hash
- Importer or arbiter approves
- Exporter claims after the dispute window closes
- Importer reclaims if not shipped by the export deadline
- Unfunded deals can be cancelled
- Disputes let the arbiter sign a resolution; after 2× the dispute window from the export deadline the escrow auto-resolves by the arbiter's resolution or returns to the exporter
- Staking system for exporters (capped per exporter)

## Payment Flow

1. Exporter logs in and opens an escrow deal (amount, export deadline, dispute window, importer, arbiter)
2. Backend creates on-chain intent via `TradeEscrow.openDeal()`
3. Backend generates QR code with escrow details
4. Importer scans QR or opens escrow link
5. Importer connects wallet, switches to Polygon Amoy
6. Importer approves token spending to TradeEscrow
7. Importer executes `TradeEscrow.fund()`
8. Backend verifies transaction on-chain (receipt + events)
9. Escrow status updated only after on-chain confirmation

## API Reference

See `docs/API.md` for complete endpoint documentation.

## Setup Instructions

### Prerequisites

- Node.js 22+
- Foundry (foundryup)
- MySQL 8+ (or Docker)

### Installation

```bash
# Clone repository
cd /path/to/stablecoin-gateway/stablecoin-gateway

# Install dependencies
npm install

# Install Solidity dependencies
cd contracts
forge install foundry-rs/forge-std --no-commit
forge install OpenZeppelin/openzeppelin-contracts --no-commit
cd ..

# Configure environment
cp .env.example .env
# Edit .env with your private keys, secrets, and RPC URLs
```

### Compile and Test Contracts

```bash
cd contracts
forge build
forge test -vvv
cd ..
```

### Run Tests

```bash
# Backend
npm run test --workspace backend

# Frontend
npm run test --workspace frontend

# All
npm test
```

### Typecheck

```bash
npm run typecheck
```

### Build

```bash
npm run build
```

### Local Development

```bash
# Terminal 1: MySQL
docker compose -f infra/docker-compose.yml up -d mysql

# Terminal 2: Backend
npm run dev --workspace backend

# Terminal 3: Frontend
npm run dev --workspace frontend
```

Backend: http://localhost:4000/health  
Frontend: http://localhost:3000

### Hosting Deployment (Render + Vercel)

For the public testnet demonstration, the frontend is hosted on Vercel, the API on Render, and the
database on MySQL 8. Exact dashboard settings, build/start commands, the full environment
variable split (public vs. secret), and the deployment verification checklist are documented in
[`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md#hosting-deployment-render--vercel).
The Render service settings are also encoded as a Blueprint in `render.yaml`.

## Deployment

### Deploy to Polygon Amoy (80002)

```bash
cd contracts
source ../.env
DEPLOYER_PRIVATE_KEY="$POLYGON_AMOY_PRIVATE_KEY" \
  forge script script/DeployEscrow.s.sol:DeployEscrow \
    --rpc-url "$POLYGON_AMOY_RPC_URL" \
    --broadcast \
    --chain-id 80002
```

Save the `TradeEscrow` deployment address. The contract is deployed only on Polygon Amoy; there is no second network.

### Configure Backend

Fill in contract addresses in `.env`:

```
POLYGON_AMOY_TOKEN_ADDRESS=0x...
POLYGON_AMOY_ESCROW_ADDRESS=0x1774e09397f5f5c258E695c691A309bFf42c906d
```

### Configure Frontend

Copy `frontend/.env.example` to `frontend/.env.local` and fill in public contract addresses.

## Environment Variables

See `.env.example` for all required variables. Never commit real private keys or secrets.

## Testing

### Smart Contract Tests

Foundry tests for `TradeEscrow` cover deal opening, funding, shipment marking, approval, claiming after deadline, reclaim-if-not-shipped, cancellation of unfunded deals, dispute, and arbiter resolution.

### Backend Tests

Vitest tests covering chain configuration, authentication, merchant isolation, webhook security, and Prisma schema validation.

### Frontend Tests

Vitest tests covering frontend chain configuration.

## Limitations

- The escrow token is a test 2-decimal ERC-20 used only for Polygon Amoy demos, not a real stablecoin
- Dispute resolution requires the arbiter to sign before the timeout
- Backend charge automation requires explicit customer authorization
- No KYC/AML integration
- No ERC-4337 account abstraction

## Security

- JWT authentication for all merchant operations
- Merchant isolation (merchants can only access their own data)
- Webhook HMAC-SHA256 authentication with timing-safe comparison
- Webhook replay protection via unique event IDs
- On-chain verification (never trust frontend payment claims)
- ReentrancyGuard on all state-changing contract functions
- Checks-Effects-Interactions pattern

See `docs/SECURITY.md` for details.

## License

MIT
