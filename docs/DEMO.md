# Demonstration Guide

This document provides a step-by-step demonstration script for the single-chain escrow product on Polygon Amoy.

## Prerequisites

1. TradeEscrow deployed to Polygon Amoy (see `docs/DEPLOYMENT.md`)
2. Backend and frontend running locally
3. Contract addresses configured in `.env` and `frontend/.env.local`
4. Test wallets with POL gas and mDDSC on Polygon Amoy
5. MySQL running

## Demo 1: Open and Fund an Escrow Deal

### Part A: Merchant Onboards

1. Open `http://localhost:3000/register`
2. Register a merchant account (name, email, password, wallet address)
3. Save the JWT token and merchantId from the response
4. Open `http://localhost:3000/login` and sign in
5. After sign-in, the embedded Polygon Amoy wallet is created or retrieved

### Part B: Open a Deal

1. Open `http://localhost:3000/escrow`
2. Connect or select the importer wallet
3. Open a deal: specify importer, amount, export deadline, dispute window, arbiter
4. Confirm the `openDeal` transaction in the wallet
5. Record the dealId returned by the transaction

### Part C: Fund the Deal

1. Connect the importer wallet (the party funding the deal)
2. Switch to Polygon Amoy (chain ID 80002) if needed
3. Approve mDDSC spending to TradeEscrow
4. Call `fund(dealId)` on-chain
5. Confirm the funding transaction
6. Verify the deal status shows "Funded" on the explorer: `https://amoy.polygonscan.com/tx/<txHash>`

## Demo 2: Ship, Approve and Claim

1. The exporter marks the deal shipped: `markShipped(dealId, evidenceHash)`
2. Both parties approve: `approve(dealId)`
3. After the export deadline, either party claims: `claimAfterDeadline(dealId)`
4. Verify the claim transaction on `https://amoy.polygonscan.com/`

## Demo 3: Dispute and Resolution

1. Either party disputes a shipped deal: `dispute(dealId)`
2. The arbiter signs a resolution: `signResolution(dealId, resolutionBps)`
3. The arbiter resolves the timeout: `resolveTimeout(dealId)`
4. Verify the resolution on-chain

## Demo 4: Reclaim and Cancel

1. If the exporter never ships, the importer reclaims: `reclaimIfNotShipped(dealId)`
2. If a deal was never funded, either party cancels: `cancelUnfunded(dealId)`
3. Verify the reclaim/cancel transaction on-chain

## Demo 5: Edge Cases

### Insufficient Token Balance
- Attempt to fund a deal with insufficient mDDSC
- Verify the transaction reverts

### Deal Already Funded
- Attempt to fund an already-funded deal
- Verify the contract rejects the duplicate fund

### Invalid Deal ID
- Attempt to fund or read a non-existent deal
- Verify the contract returns the not-found status

### Wrong Chain
- Attempt to interact with the contract on a chain other than Polygon Amoy
- Verify the frontend and backend reject the request

## Verification Checklist

- [] Merchant can register and login
- [] Embedded Polygon Amoy wallet is created or retrieved on sign-in
- [] Escrow deal opened on-chain on Polygon Amoy
- [] Deal funded by the importer wallet
- [] On-chain deal status verified independently by the backend
- [] Deal shipped, approved, and claimed
- [] Dispute and arbiter resolution work
- [] Reclaim and cancel work for unfunded or unshipped deals
- [] Edge cases revert as expected
- [] Backend `GET /api/escrow/:dealId` returns verified on-chain status
