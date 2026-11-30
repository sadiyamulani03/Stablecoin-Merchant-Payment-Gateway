import fs from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {getAddress, isAddress} from "ethers";

/// Chain metadata is the only place a chain id, explorer or env-var prefix is written down.
/// Addresses and the deployment block come from deployments/<chainId>.json, which the deploy
/// script writes and the frontend build also consumes.
type ChainMeta = {
  key: string;
  chainId: number;
  name: string;
  nativeCurrency: string;
  rpcEnv: string;
  defaultRpc: string;
  explorer: string;
};

const CHAIN_META: ChainMeta[] = [
  {
    key: "polygon-amoy",
    chainId: 80002,
    name: "Polygon Amoy",
    nativeCurrency: "POL",
    rpcEnv: "POLYGON_AMOY_RPC_URL",
    defaultRpc: "https://polygon-amoy-bor-rpc.publicnode.com",
    explorer: "https://amoy.polygonscan.com",
  },
  {
    key: "ethereum-sepolia",
    chainId: 11155111,
    name: "Ethereum Sepolia",
    nativeCurrency: "ETH",
    rpcEnv: "SEPOLIA_RPC_URL",
    defaultRpc: "https://ethereum-sepolia-rpc.publicnode.com",
    explorer: "https://sepolia.etherscan.io",
  },
];

export type DeploymentFile = {
  chainId: number;
  key: string;
  name: string;
  nativeCurrency: string;
  rpcUrl: string;
  explorer: string;
  token: {address: string; symbol: string; decimals: number};
  escrow: {address: string; deployer: string; blockNumber: number; txHash: string};
  deployedAt: string;
};

export type ChainConfig = ChainMeta & {
  rpcUrl: string;
  tokenAddress: string;
  tokenSymbol: string;
  tokenDecimals: number;
  escrowAddress: string;
  startBlock: number;
  deployedAt: string;
};

function findDeploymentsDir(): string {
  if (process.env.DEPLOYMENTS_DIR) return path.resolve(process.env.DEPLOYMENTS_DIR);
  const starts = [process.cwd(), path.dirname(fileURLToPath(import.meta.url))];
  for (const start of starts) {
    let current = path.resolve(start);
    for (let depth = 0; depth < 8; depth++) {
      const candidate = path.join(current, "deployments");
      if (fs.existsSync(candidate)) return candidate;
      const parent = path.dirname(current);
      if (parent === current) break;
      current = parent;
    }
  }
  return path.resolve(process.cwd(), "deployments");
}

function readDeployment(chainId: number): DeploymentFile | null {
  const file = path.join(findDeploymentsDir(), `${chainId}.json`);
  if (!fs.existsSync(file)) return null;
  try {
    return JSON.parse(fs.readFileSync(file, "utf8")) as DeploymentFile;
  } catch (error) {
    throw new Error(`deployments/${chainId}.json is not valid JSON: ${String(error)}`);
  }
}

function normaliseAddress(value: string | undefined): string {
  if (!value || !isAddress(value)) return "";
  return getAddress(value);
}

function buildChain(meta: ChainMeta): ChainConfig {
  const deployment = readDeployment(meta.chainId);
  return {
    ...meta,
    rpcUrl: process.env[meta.rpcEnv] || deployment?.rpcUrl || meta.defaultRpc,
    tokenAddress: normaliseAddress(deployment?.token?.address),
    tokenSymbol: deployment?.token?.symbol || "mDDSC",
    tokenDecimals: deployment?.token?.decimals ?? 2,
    escrowAddress: normaliseAddress(deployment?.escrow?.address),
    startBlock: deployment?.escrow?.blockNumber ?? 0,
    deployedAt: deployment?.deployedAt ?? "",
  };
}

export const CHAINS: Record<string, ChainConfig> = Object.fromEntries(
  CHAIN_META.map((meta) => [meta.key, buildChain(meta)]),
);

export type ChainKey = keyof typeof CHAINS;

export const DEFAULT_CHAIN_KEY: string =
  process.env.DEFAULT_CHAIN_KEY ||
  (process.env.DEFAULT_CHAIN_ID
    ? (CHAIN_META.find((meta) => meta.chainId === Number(process.env.DEFAULT_CHAIN_ID))?.key ??
      "polygon-amoy")
    : "polygon-amoy");

export function getChain(value?: unknown): ChainConfig {
  const raw = value === undefined || value === null || value === "" ? DEFAULT_CHAIN_KEY : String(value);
  const byKey = CHAINS[raw];
  if (byKey) return byKey;
  const byId = Object.values(CHAINS).find((chain) => String(chain.chainId) === raw);
  if (byId) return byId;
  throw new Error(`Unsupported chain "${raw}". Allowed: ${Object.keys(CHAINS).join(", ")}.`);
}

export function defaultChain(): ChainConfig {
  return getChain(DEFAULT_CHAIN_KEY);
}

/// Fails fast when the chain the API claims to serve has no deployment, instead of answering with
/// an empty address at request time.
export function assertChainConfigured(chain: ChainConfig): void {
  if (!chain.escrowAddress || !chain.tokenAddress) {
    throw new Error(
      `deployments/${chain.chainId}.json has no escrow/token address; deploy and run scripts/sync-deployment.mjs`,
    );
  }
}
