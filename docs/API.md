# API Reference

Base URL: `http://localhost:4000` (development)

All request/response bodies are JSON unless otherwise noted.

## Authentication

Endpoints marked `(auth)` require a valid JWT in the `Authorization: Bearer <token>` header.

Tokens are obtained via `/api/auth/login` or `/api/merchants/onboard` and expire after 12 hours.

---

## Merchant Management

### POST /api/merchants/onboard

Register a new merchant account and receive a JWT.

**Body:**
```json
{
  "name": "string (min 2)",
  "tradeLicense": "string (min 2)",
  "emirate": "string (min 2)",
  "category": "string (min 2)",
  "settlementPreference": "stablecoin | partner-fiat",
  "walletAddress": "string (valid Ethereum address)",
  "email": "string (valid email)",
  "password": "string (min 10)"
}
```

**Response (201):**
```json
{
  "merchantId": "string",
  "walletAddress": "string",
  "status": "testnet_active",
  "token": "JWT string"
}
```

**Errors:** 400 (invalid input), 409 (email already registered)

---

### POST /api/auth/login

Authenticate a merchant and receive a JWT.

**Body:**
```json
{
  "email": "string",
  "password": "string"
}
```

**Response (200):**
```json
{
  "token": "JWT string",
  "merchantId": "string",
  "name": "string"
}
```

**Errors:** 400 (invalid input), 401 (invalid credentials)

---

### GET /api/merchants/:id (auth)

Get merchant profile and payment statistics.

**Auth:** JWT required. Merchant can only access their own profile.

**Response (200):**
```json
{
  "merchant": {
    "_id": "string",
    "name": "string",
    "email": "string",
    "walletAddress": "string",
    "status": "testnet_active",
    ...
  },
  "stats": {
    "paymentCount": number,
    "paidCount": number
  }
}
```

**Errors:** 401 (unauthenticated), 403 (forbidden - wrong merchant), 404 (not found)

---

## Escrow

### GET /api/escrow/:dealId (auth)

Get an on-chain escrow deal with independent RPC verification.

**Auth:** JWT required. The authenticated merchant must own the deal.

**Path:** `dealId` — the bytes32 deal identifier returned when the deal was opened.

**Response (200):**
```json
{
  "dealId": "string",
  "exporter": "string",
  "importer": "string",
  "arbiter": "string",
  "amount": "string",
  "exportDeadline": number,
  "disputeWindow": number,
  "shippedAt": number,
  "disputedAt": number,
  "resolutionBps": number,
  "votes": number,
  "importerSigned": boolean,
  "exporterSigned": boolean,
  "status": number
}
```

**Errors:** 400 (malformed `dealId`), 401 (unauthenticated), 404 (deal not found on chain), 502 (RPC read failed - deal status unknown), 503 (escrow contract not configured). A failure is never answered with a zeroed deal.

**Security:** Deal status is always verified against the TradeEscrow contract via RPC. Frontend-provided status is never trusted.

---

## Webhooks

### POST /api/webhooks/chain

Receive escrow chain event notifications with HMAC authentication.

**Headers:**
- `x-webhook-signature`: HMAC-SHA256 hex digest of request body using `WEBHOOK_SECRET`

**Body:**
```json
{
  "eventId": "string (min 8 chars)",
  "event": "DealOpened | DealFunded | DealShipped | DealApproved | DealClaimed | DealReclaimed | DealDisputed | DealResolved | DealCancelled",
  "dealId": "string",
  "chain": "polygon-amoy"
}
```

**Response (200):**
```json
{
  "accepted": true,
  "eventId": "string",
  "duplicate": true | false (optional, only on replay)
}
```

**Errors:** 401 (invalid signature), 400 (invalid payload), 503 (secret not configured)

**Security:** 
- HMAC compared using `crypto.timingSafeEqual` (timing-safe)
- Duplicate event IDs rejected (idempotent)
- Deal state is NOT updated by webhook; verified independently via RPC

---

## Health

### GET /health

**Response (200):**
```json
{
  "status": "ok",
  "service": "stablecoin-gateway-api",
  "networks": [
    {"key": "polygon-amoy", "chainId": 80002}
  ]
}
```

---

## Security Notes

- No payment success is ever accepted from frontend claims
- All payment status is verified against on-chain contract state
- Webhook notifications are informational only; they do not change payment state
- Private keys are never transmitted in API requests or responses
- JWT secrets and webhook secrets are server-only environment variables
