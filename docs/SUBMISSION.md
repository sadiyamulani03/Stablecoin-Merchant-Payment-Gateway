# Hackathon Submission

## Project Name

Stablecoin Merchant Payment Gateway

## Short Description

A single-chain Polygon Amoy escrow product enabling exporters to open trade escrow deals, importers to fund them, and a timeboxed dispute-resolution flow that releases funds only after shipment is marked and approved, or returns funds to the importer if never shipped.

## Problem

Exporters shipping goods to importers need a secure, non-custodial escrow that releases funds only when the exporter ships and the importer approves, with a clear deadline path for reclaim and an arbiter-driven dispute resolution. Existing solutions are either custodial, require heavy integration, or provide no automated deadline-based resolution.

## Solution

A complete full-stack escrow product with:

1. **Escrow Dashboard** - Register, login, open escrow deals, view deal status
2. **Customer/Importer Checkout** - Connect wallet, switch network, approve tokens, fund escrow
3. **On-Chain Verification** - Backend independently verifies every escrow action against smart contract state
4. **Single-Testnet Product** - One deployment on Polygon Amoy
5. **Dispute Resolution** - Arbiter signs resolution; timeout auto-releases according to the arbiter's decision

## Innovation

- **Non-custodial escrow**: Funds sit in the `TradeEscrow` contract; neither party can steal them
- **Deadline-based release**: Exporter claims only after the dispute window; importer reclaims if never shipped
- **Arbiter dispute path**: If the deal is disputed, the arbiter signs a resolution and the escrow auto-resolves by timeout
- **Timeboxed windows**: Export deadline and dispute window are set at deal creation and enforced on-chain
- **On-chain verification**: Backend never trusts frontend escrow claims; every action is verified against smart contract state via RPC

## Technical Implementation

### Smart Contracts (Solidity 0.8.20 + Foundry)

- `TradeEscrow`: Escrow deals with exporter/importer/arbiter roles, funding, shipment marking, approval, deadline-based claiming, reclaim-if-not-shipped, cancellation of unfunded deals, dispute + arbiter resolution, and a stake system for exporters.
- Token: test 2-decimal ERC-20 used as the escrow token for Polygon Amoy demos.

### Backend (Fastify + TypeScript + ethers.js v6)

- JWT authentication, Zod validation, MySQL / Prisma persistence
- On-chain escrow verification (receipt + events)
- Webhook HMAC-SHA256 with timing-safe comparison and replay protection

### Frontend (Next.js 16 App Router + React + Tailwind)

- Exporter onboarding/login/dashboard
- Escrow deal creation page with wallet connection and network switching
- QR code generation and display
- Escrow detail page showing deal state

## Blockchain Integration

- Single Polygon Amoy deployment
- Chain ID validation (80002 only)
- Contract address configured per deployment
- Event verification via contract reads
- Transaction receipt verification

`TradeEscrow` deployed at `0x1774e09397f5f5c258E695c691A309bFf42c906d` (tx `0xc540586ddf325ad34e3a67f61855974332e2d9f93d5a8f3536de81fc692af006`, deployer `0x03cc69063fc9739d172182c4c7a808eef2531a738e8b8d244c0440d4392ecc25`).

## Target Audience

- Exporters who want a non-custodial escrow for cross-border trade
- Importers who want guaranteed release only after shipment is verified
- Arbiters who mediate trade disputes within a timeboxed window
- Developers building escrow products on EVM testnets

## Demonstration Steps

1. Register as exporter at `/register`
2. Login at `/login`
3. Open escrow deal at `/escrow` (enter amount, export deadline, dispute window, importer, arbiter)
4. View escrow details and QR code
5. Importer opens escrow link
6. Importer connects wallet, switches to Polygon Amoy, approves tokens, funds escrow
7. Exporter marks shipment
8. Importer approves
9. Exporter claims after the dispute window
10. Verify escrow status on the dashboard
11. Optionally test dispute flow via the arbiter

## Live Application

Backend: http://localhost:4000/health  
Frontend: http://localhost:3000

## Limitations

- The escrow token is a test 2-decimal ERC-20 used only for Polygon Amoy demos, not real money
- Polygon Amoy RPC connectivity dependent on network access
- Dispute resolution requires the arbiter to sign before the timeout
- No KYC/AML or production-grade security audit
