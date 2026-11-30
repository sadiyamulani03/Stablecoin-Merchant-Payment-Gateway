# Networks

Deployment data is the single source of truth: `deployments/<chainId>.json`.

## Polygon Amoy — primary

| Field | Value |
|---|---|
| Chain ID | 80002 (`0x13882`) |
| RPC | `https://polygon-amoy-bor-rpc.publicnode.com` |
| Explorer | https://amoy.polygonscan.com |
| Native currency | POL |
| TradeEscrow | `0x5FCeCa6BF91E6b6db9c5F6602C1019132ac6e0aA` |
| Token (mDDSC) | `0x06289D9c452369abcb9bc1b5D6Adf80982C5679C` |
| Deployment block | 54206500 |
| Deploy tx | `0x67aefda6fbb5b8f3a170628a957b90756e400f24ff413ca2fb6ebf72463d2900` |
| Verification | Sourcify `exact_match` |

RPC notes from this build:

| Endpoint | Result |
|---|---|
| `polygon-amoy-bor-rpc.publicnode.com` | works (use this) |
| `polygon-amoy.drpc.org` | intermittent `Request timeout on the free plan` |
| `rpc-amoy.polygon.technology` | DNS did not resolve |
| `polygon-amoy.g.alchemy.com` | requires a key |

## Ethereum Sepolia — optional

| Field | Value |
|---|---|
| Chain ID | 11155111 |
| RPC | `https://ethereum-sepolia-rpc.publicnode.com` |
| Explorer | https://sepolia.etherscan.io |
| Deployment | none (empty `deployments/11155111.json`) |

The chain is allowlisted so the product is chain-agnostic, but there is no deployment and the UI marks
it as not deployed. Adding it is the same deploy + `sync-deployment.mjs` flow with chain id 11155111.

## Adding a chain

1. Add an entry to `CHAIN_META` in `backend/src/config/chains.ts` (key, id, explorer, RPC env var).
2. Deploy with `--chain-id <id>` and run `node scripts/sync-deployment.mjs <id>`.
3. Run `node scripts/sync-frontend-deployments.mjs` (also runs automatically on dev/build).
4. Confirm `GET /api/chains` lists it with real addresses.
