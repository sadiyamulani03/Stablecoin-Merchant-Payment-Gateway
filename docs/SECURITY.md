# Security

## Authentication

### JWT Authentication
- All merchant mutation endpoints require a valid JWT
- JWT issued on merchant registration (`/api/merchants/onboard`) and login (`/api/auth/login`)
- JWT expires after 12 hours
- JWT secret must be at least 32 characters in production
- JWT secret is server-only; never exposed to frontend

### Merchant Isolation
- Every merchant-scoped endpoint verifies `merchantId` ownership
- Merchants can only access their own profile
- Cross-merchant access returns 403 Forbidden

## Smart Contract Security

### Access Control
- `Ownable` pattern on TradeEscrow
- Only owner can: administrative actions as defined by the contract
- Parties can only perform their own actions: fund, approve, mark shipped, claim, reclaim, cancel, dispute, sign resolution
- Arbiter can: stake, unstake, sign resolution, resolve timeout

### Reentrancy Protection
- `ReentrancyGuard` on all state-changing functions
- `nonReentrant` modifier is the first modifier on functions where applicable

### Checks-Effects-Interactions
- State updated before external token transfers
- Deal state changes applied before token movements

### Replay and Double-Spend Protection
- Deal ID is a unique bytes32 identifier
- Deal state checked before each action (must be in the correct status)
- State updated immediately after check, before transfer
- Prevents double funding, double approval, and replayed actions

### Token Security
- MockDDSC uses OpenZeppelin ERC20 with SafeERC20
- `safeTransferFrom` and `safeTransfer` used for all token movements
- Zero address checks on all address parameters

## Webhook Security

### HMAC Authentication
- All webhook requests require `x-webhook-signature` header
- Signature is HMAC-SHA256 of request body using `WEBHOOK_SECRET`
- Comparison uses `crypto.timingSafeEqual()` to prevent timing attacks

### Replay Protection
- Each webhook event has a unique `eventId`
- Event IDs are persisted in MySQL with a unique constraint
- Duplicate event IDs return idempotent response (no state change)
- Webhook does NOT update deal state; deal state is verified independently via RPC

## Transaction Verification

### Never Trust Frontend
- Deal status is NEVER accepted from frontend-provided data
- Backend independently queries the TradeEscrow contract via RPC
- Verifies: deal ID, amount, parties, status
- Only on-chain confirmed states are returned to the frontend

### RPC Verification
- `getOnchainDeal()` calls `TradeEscrow.getDeal()` directly
- Compares deal ID, amount, parties, and status
- Failed, reverted, or missing deals are never reported as funded

## Environment Security

### Secrets Management
- `JWT_SECRET`: Server-only, minimum 32 characters
- `WEBHOOK_SECRET`: Server-only, long random value
- `POLYGON_AMOY_PRIVATE_KEY`: Server-only, deployer key for Polygon Amoy
- `DATABASE_URL`: Server-only database connection string
- None of these are exposed in frontend bundle or API responses

### .env Handling
- `.env.example` committed with placeholders only
- `.env` is gitignored and never committed
- Frontend uses `NEXT_PUBLIC_*` prefixed variables (public contract addresses only)
- No private keys or server secrets in frontend environment variables

## Known Limitations

- MockDDSC has unrestricted mint (testnet only)
- No KYC/AML integration
- No ERC-4337 account abstraction
- No rate limiting on public endpoints (health, webhook)

## Security Contact

Report security issues through the project's issue process. Do not disclose publicly until reviewed.
