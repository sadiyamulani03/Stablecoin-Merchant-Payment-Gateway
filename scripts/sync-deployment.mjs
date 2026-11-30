import fs from "node:fs";
import path from "node:path";
import {getAddress, JsonRpcProvider} from "ethers";

/// Copies the latest broadcast receipt into deployments/<chainId>.json, the single source of
/// truth read by the backend, the frontend build and the docs.
const chainId = process.argv[2];
if (!chainId) {
  console.error("usage: node scripts/sync-deployment.mjs <chainId>");
  process.exit(1);
}

const root = path.resolve(import.meta.dirname, "..");
const receiptPath = path.join(root, "contracts", "broadcast", "DeployEscrow.s.sol", chainId, "run-latest.json");
const deploymentPath = path.join(root, "deployments", `${chainId}.json`);

if (!fs.existsSync(receiptPath)) {
  console.error(`No broadcast receipt at ${receiptPath}. Run the deploy script first.`);
  process.exit(1);
}

const receipt = JSON.parse(fs.readFileSync(receiptPath, "utf8"));
const deployment = JSON.parse(fs.readFileSync(deploymentPath, "utf8"));

const created = receipt.transactions.filter((tx) => tx.transactionType === "CREATE");
const escrowTx = created.find((tx) => tx.contractName === "TradeEscrow");
const tokenTx = created.find((tx) => tx.contractName === "MockDDSC");

if (!escrowTx?.contractAddress) {
  console.error("Receipt has no TradeEscrow deployment.");
  process.exit(1);
}

const provider = new JsonRpcProvider(deployment.rpcUrl);
const onchain = await provider.getTransactionReceipt(escrowTx.hash);

deployment.escrow = {
  ...deployment.escrow,
  address: getAddress(escrowTx.contractAddress),
  deployer: getAddress(receipt.transactions[0]?.transaction?.from ?? deployment.escrow.deployer),
  blockNumber: onchain?.blockNumber ?? 0,
  txHash: escrowTx.hash
};
if (tokenTx?.contractAddress) {
  deployment.token = {...deployment.token, address: getAddress(tokenTx.contractAddress)};
}
deployment.deployedAt = new Date().toISOString();

fs.writeFileSync(deploymentPath, `${JSON.stringify(deployment, null, 2)}\n`);
console.log(`Updated deployments/${chainId}.json`);
console.log(`  escrow: ${deployment.escrow.address}`);
console.log(`  token:  ${deployment.token.address}`);
