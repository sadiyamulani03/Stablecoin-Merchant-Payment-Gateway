# Test and acceptance checklist

## Automated checks
- `cd contracts && forge build && forge test -vvv`
- `npm run typecheck`
- `npm test`
- `npm run build`

## Manual acceptance
1. Deploy TradeEscrow to Polygon Amoy.
2. Confirm the deploy script reports chain ID 80002 and save the escrow address.
3. Configure backend and frontend address variables for Polygon Amoy.
4. Start MySQL, backend, and frontend.
5. Register a merchant with a test wallet address.
6. Open an escrow deal from the frontend.
7. Fund the deal from the customer wallet, switch to Polygon Amoy, approve mDDSC, and confirm.
8. Verify TradeEscrow state and token balances on the explorer.
9. Confirm the API returns the deal status after independent RPC verification.
10. Test deal lifecycle: open, fund, mark shipped, approve, claim, reclaim, cancel, dispute, and resolution through Foundry tests.

## Expected constraints
- An escrow deal requires a configured backend testnet signer and deployed TradeEscrow.
- A customer needs test gas (POL) and mDDSC on Polygon Amoy.
- Dispute and resolution are contract actions; the arbiter may sign a resolution when a deal is disputed.
- The gateway verifies deal status independently via RPC; frontend-provided status is never trusted.
