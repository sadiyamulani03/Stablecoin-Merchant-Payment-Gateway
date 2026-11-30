#!/usr/bin/env bash
# Runs the demo flows against the chain in deployments/<chainId>.json and prints explorer links.
# Usage: ./scripts/demo-flow.sh [chainId] [rpcUrl]
set -euo pipefail
cd "$(dirname "$0")/.."

CHAIN_ID="${1:-80002}"
RPC_URL="${2:-https://polygon-amoy-bor-rpc.publicnode.com}"
DEPLOYMENT="deployments/${CHAIN_ID}.json"

if [ ! -f "$DEPLOYMENT" ]; then
  echo "Missing $DEPLOYMENT" >&2
  exit 1
fi

TOKEN_ADDRESS=$(node -e "console.log(require('./${DEPLOYMENT}').token.address)")
ESCROW_ADDRESS=$(node -e "console.log(require('./${DEPLOYMENT}').escrow.address)")
EXPLORER=$(node -e "console.log(require('./${DEPLOYMENT}').explorer)")
EXPLORER="${EXPLORER%/}"

# shellcheck disable=SC1091
set -a; source .env; set +a
if [ -z "${POLYGON_AMOY_PRIVATE_KEY:-}" ]; then
  echo "POLYGON_AMOY_PRIVATE_KEY is not set in .env" >&2
  exit 1
fi

cd contracts
PRIVATE_KEY="$POLYGON_AMOY_PRIVATE_KEY" \
TOKEN_ADDRESS="$TOKEN_ADDRESS" \
ESCROW_ADDRESS="$ESCROW_ADDRESS" \
# Amoy's public RPC rejects a 1-wei tip, so pin a tip above its 25 gwei minimum.
./forge.exe script script/DemoFlow.s.sol:DemoFlow \
  --rpc-url "$RPC_URL" --broadcast --chain-id "$CHAIN_ID" \
  --priority-gas-price 30000000000 --gas-estimate-multiplier 150

echo ""
echo "Transactions:"
node -e "
const r = require('./broadcast/DemoFlow.s.sol/${CHAIN_ID}/run-latest.json');
for (const tx of r.transactions) {
  console.log('  ${EXPLORER}/tx/' + tx.hash + '  ' + (tx.function || tx.transactionType));
}
"
