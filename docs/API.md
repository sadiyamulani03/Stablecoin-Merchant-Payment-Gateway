# API

Base URL: `NEXT_PUBLIC_API_URL`. All responses are JSON. Auth is a `gateway_session` httpOnly cookie;
there is no bearer token.

## Public

### `GET /health`
Liveness. Always 200 while the process is up.
```json
{"status":"ok","service":"stablecoin-gateway-api","database":"connected",
 "chains":[{"key":"polygon-amoy","chainId":80002,"configured":true}]}
```

### `GET /ready`
Readiness. 200 only when the database is connected and the default chain has a deployment.

### `GET /api/chains`
Allowlist with addresses read from `deployments/*.json`.
```json
{"default":"polygon-amoy","chains":[{"key":"polygon-amoy","chainId":80002,
  "explorer":"https://amoy.polygonscan.com","tokenAddress":"0x…","escrowAddress":"0x…","configured":true}]}
```

### `GET /api/deals?wallet=0x…&role=exporter|importer|arbiter|all&chainId=80002&status=1&limit=50`
Wallet and role are required (role defaults to `all`). Addresses are matched case-insensitively.
```json
{"chainId":80002,"decimals":2,"deals":[{"dealId":"0x…","amount":"1000.0","amountRaw":"100000",
  "status":1,"statusName":"Funded","exporter":"0x…","importer":"0x…","arbiter":"0x…",
  "exportDeadline":1802592000,"disputeWindow":604800,"feeBps":100,"evidenceHash":"0x…"}]}
```

### `GET /api/deals/:dealId`
On-chain truth plus the indexed timeline.
```json
{"source":"chain","chainId":80002,"explorer":"https://amoy.polygonscan.com",
 "token":{"address":"0x…","symbol":"mDDSC","decimals":2},
 "deal":{"status":2,"statusName":"Shipped","amount":"1000.0","evidenceHash":"0x…"},
 "timeline":[{"name":"DealShipped","blockNumber":54206600,"txHash":"0x…","args":{}}]}
```
- `404 DEAL_NOT_FOUND` — the contract returns a zeroed struct.
- `502 CHAIN_UNAVAILABLE` — RPC failed and no indexed copy exists.
- If the RPC fails but an indexed copy exists: 200 with `"source":"index","stale":true`.

### `GET /api/stats?chainId=80002`
```json
{"totalDeals":5,"byStatus":{"Funded":1,"Shipped":1,"Settled":2,"Unfunded":1},
 "settledVolume":"2000.0","lockedVolume":"3000.0","decimals":2}
```

### `POST /api/webhooks/chain`
HMAC-SHA256 over the raw JSON body in `x-webhook-signature`. Duplicate `eventId` returns
`{"accepted":true,"duplicate":true}`. 401 for a bad signature, 400 for an unknown chain/event.

## Auth

### `POST /api/auth/nonce`
`{"address":"0x…"}` → `{"nonce","expiresAt","domain","chainId"}`. Nonces are single use, expire in
5 minutes, and are bound to the address.

### `POST /api/auth/verify`
`{"message":"<EIP-4361 message>","signature":"0x…"}`. Validates domain, chain allowlist, ±10 minute
issue window, nonce ownership/expiry/single use and the signature. Sets the session cookie.

### `POST /api/auth/logout`
Clears the cookie.

### `GET /api/auth/me`
Requires the cookie. `{"walletAddress":"0x…","merchant":{…}|null}`.

## Merchant

### `POST /api/merchants/onboard`
Requires the cookie. Optional profile fields (`name`, `tradeLicense`, `emirate`, `category`,
`settlementPreference`). Upserts the profile for the session wallet. Creates no funds movement.

## Errors

| Status | Code | Meaning |
|---|---|---|
| 400 | `INVALID_DEAL_ID` | deal id is not 32-byte hex |
| 401 | `UNAUTHORIZED` / `SIWE_INVALID` | missing session / signature rejected |
| 404 | `DEAL_NOT_FOUND` | contract has no such deal |
| 429 | — | rate limit (120/min global, 20/min nonce, 10/min verify) |
| 502 | `CHAIN_UNAVAILABLE` | RPC failed and nothing was indexed |
| 503 | `DB_UNAVAILABLE` | MySQL not connected |
