# Network configuration

## Polygon Amoy

- Chain ID: 80002
- RPC: https://polygon-amoy.drpc.org (the former `rpc-amoy.polygon.technology` host no longer resolves)
- Native token: POL (wallets/docs may still label old faucet balances MATIC)
- Explorer: https://amoy.polygonscan.com/
- Faucet: https://faucet.polygon.technology/

This product runs a single deployment of `TradeEscrow` on Polygon Amoy. Set that deployment's address in both backend `.env` and frontend `.env.local`.

## Current deployment

`TradeEscrow` is deployed once, on Polygon Amoy, as the non-custodial export escrow for the product.

| Contract | Polygon Amoy (80002) |
|---|---|
| TradeEscrow | `0x1774e09397f5f5c258E695c691A309bFf42c906d` |

Backend environment variables that carry this value:

| Contract | Backend variable | Frontend variable |
|---|---|---|
| TradeEscrow | `POLYGON_AMOY_ESCROW_ADDRESS` | `NEXT_PUBLIC_POLYGON_ESCROW_ADDRESS` |

## RPC endpoints and credentials

`POLYGON_AMOY_RPC_URL` normally points at a provider URL that embeds an API key
(for example an Alchemy app key). Treat it as a secret: keep it in the backend `.env` only, mark
it `sync: false` in `render.yaml`, and never commit it. Rotate the key before sharing the
repository or deploying to a hosted platform.

## Administrative controls

`TradeEscrow` is an OpenZeppelin `Ownable` contract. The current owner is
the deployer account. Ownership transfer is **single-step and immediate** (`transferOwnership`), so
verify the destination address before broadcasting. `TradeEscrow` exposes stake/unstake for exporters and the
escrow release functions above; it does **not** expose `setTreasury` (the escrow token address is fixed
at construction). The test escrow token has no owner and its `mint` function is intentionally unrestricted
on testnets.
