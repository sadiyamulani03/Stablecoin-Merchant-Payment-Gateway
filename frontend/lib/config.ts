import deploymentFile from "./deployments.json";

const configuredApiUrl = (process.env.NEXT_PUBLIC_API_URL || "").trim();

/// In production the app calls its own `/api/*`, which next.config.ts rewrites to the backend, so
/// requests and the session cookie are same-origin. Local development talks to the API directly.
export const API_URL =
  process.env.NODE_ENV === "production"
    ? ""
    : configuredApiUrl
      ? configuredApiUrl.replace(/\/+$/, "")
      : "http://localhost:4000";

export const API_URL_CONFIGURED = process.env.NODE_ENV === "production" || API_URL.length > 0;

type DeploymentEntry = (typeof deploymentFile.chains)[number];

export type Network = {
  name: string;
  shortName: string;
  chainId: number;
  chainHex: string;
  rpc: string;
  explorer: string;
  currency: string;
  tokenSymbol: string;
  tokenDecimals: number;
};

/// The chain allowlist is generated from deployments/*.json; no chain id or explorer is written
/// down in a component. Sepolia is present but only becomes usable once it has a deployment.
export const NETWORKS = Object.fromEntries(
  deploymentFile.chains.map((chain: DeploymentEntry) => [
    chain.key,
    {
      name: chain.name,
      shortName: chain.name,
      chainId: chain.chainId,
      chainHex: `0x${chain.chainId.toString(16)}`,
      rpc: chain.rpcUrl,
      explorer: chain.explorer.replace(/\/+$/, ""),
      currency: chain.nativeCurrency,
      tokenSymbol: chain.token.symbol,
      tokenDecimals: chain.token.decimals
    } satisfies Network
  ])
) as Record<string, Network>;

export type ChainKey = keyof typeof NETWORKS;

export const CHAIN_KEYS = Object.keys(NETWORKS) as ChainKey[];

export const DEFAULT_CHAIN: ChainKey =
  (process.env.NEXT_PUBLIC_DEFAULT_CHAIN as ChainKey | undefined) &&
  (process.env.NEXT_PUBLIC_DEFAULT_CHAIN as ChainKey) in NETWORKS
    ? (process.env.NEXT_PUBLIC_DEFAULT_CHAIN as ChainKey)
    : (CHAIN_KEYS.includes("polygon-amoy" as ChainKey) ? ("polygon-amoy" as ChainKey) : CHAIN_KEYS[0]);

export function getChain(value: unknown): ChainKey {
  if (typeof value === "string") {
    if (value in NETWORKS) return value as ChainKey;
    const byId = deploymentFile.chains.find((chain) => String(chain.chainId) === value);
    if (byId) return byId.key as ChainKey;
  }
  return DEFAULT_CHAIN;
}

export const DEPLOYMENTS = Object.fromEntries(
  deploymentFile.chains.map((chain: DeploymentEntry) => [
    chain.key,
    {token: chain.token.address, escrow: chain.escrow.address, startBlock: chain.escrow.blockNumber}
  ])
) as Record<ChainKey, {token: string; escrow: string; startBlock: number}>;

export const TOKEN_SYMBOL = NETWORKS[DEFAULT_CHAIN].tokenSymbol;

export const TOKEN_ABI = [
  "function approve(address spender,uint256 amount) returns (bool)",
  "function decimals() view returns (uint8)",
  "function balanceOf(address owner) view returns (uint256)",
  "function allowance(address owner,address spender) view returns (uint256)",
  "function symbol() view returns (string)",
  "function mint(address to,uint256 amount)",
  "event Transfer(address indexed from,address indexed to,uint256 value)"
];

export const ESCROW_ADDRESS = DEPLOYMENTS[DEFAULT_CHAIN].escrow;
export const ESCROW_DEPLOYED = ESCROW_ADDRESS.length > 0;

export const ESCROW_ABI = [
  "event DealOpened(bytes32 indexed dealId,address indexed exporter,address indexed importer,address arbiter,uint96 amount,uint64 exportDeadline,uint64 disputeWindow,uint16 feeBps)",
  "event DealFunded(bytes32 indexed dealId,address indexed importer,uint96 amount)",
  "event DealShipped(bytes32 indexed dealId,address indexed exporter,bytes32 evidenceHash,uint64 shippedAt)",
  "event DealApproved(bytes32 indexed dealId,address indexed signer,bool byArbiter)",
  "event DealDisputed(bytes32 indexed dealId,address indexed raisedBy,uint64 disputedAt)",
  "event ResolutionSigned(bytes32 indexed dealId,address indexed arbiter,uint16 resolutionBps)",
  "event DealSettled(bytes32 indexed dealId,uint8 indexed finalStatus,address indexed settledBy,uint96 exporterAmount,uint96 importerAmount,uint96 feeAmount)",
  "event DealCancelled(bytes32 indexed dealId,address indexed cancelledBy)",
  "function openDeal(address importer,uint96 amount,uint64 exportDeadline,uint64 disputeWindow,address arbiter,bytes32 salt) returns (bytes32)",
  "function fund(bytes32 dealId)",
  "function getDeal(bytes32 dealId) view returns (address exporter,address importer,address arbiter,address treasury,uint96 amount,uint16 feeBps,uint64 exportDeadline,uint64 disputeWindow,uint64 shippedAt,uint64 disputedAt,uint16 resolutionBps,bool importerSigned,bool exporterSigned,uint8 status,bytes32 evidenceHash)",
  "function dealExists(bytes32 dealId) view returns (bool)",
  "function markShipped(bytes32 dealId,bytes32 evidenceHash)",
  "function approve(bytes32 dealId)",
  "function claimAfterDeadline(bytes32 dealId)",
  "function reclaimIfNotShipped(bytes32 dealId)",
  "function cancelUnfunded(bytes32 dealId)",
  "function dispute(bytes32 dealId)",
  "function resolve(bytes32 dealId,uint16 resolutionBps)",
  "function resolveTimeout(bytes32 dealId)",
  "function feeBps() view returns (uint16)",
  "function treasury() view returns (address)"
];

export const DEPLOYMENT_ADDRESSES_MISSING =
  !DEPLOYMENTS[DEFAULT_CHAIN].token || !DEPLOYMENTS[DEFAULT_CHAIN].escrow;
