const configuredApiUrl = (process.env.NEXT_PUBLIC_API_URL || "").trim();

export const API_URL = configuredApiUrl
  ? configuredApiUrl.replace(/\/+$/, "")
  : process.env.NODE_ENV === "production"
    ? ""
    : "http://localhost:4000";

export const API_URL_CONFIGURED = API_URL.length > 0;

export const NETWORKS = {
  "polygon-amoy": {
    name: "Polygon Amoy",
    shortName: "Polygon Amoy",
    chainId: 80002,
    chainHex: "0x13882",
    rpc: "https://polygon-amoy.drpc.org",
    explorer: "https://amoy.polygonscan.com/",
    currency: "POL"
  }
} as const;

export type ChainKey = keyof typeof NETWORKS;

export const CHAIN_KEYS = Object.keys(NETWORKS) as ChainKey[];

export const DEFAULT_CHAIN: ChainKey = "polygon-amoy";

export function getChain(search: string | null): ChainKey {
  return "polygon-amoy";
}

export const TOKEN_SYMBOL = "USDC";

/// Circle's official testnet USDC for Polygon Amoy (6 decimals). Embedded so the wallet
/// balance card can run without NEXT_PUBLIC_POLYGON_TOKEN_ADDRESS being set.
export const DEFAULT_TOKEN_ADDRESS = "0x41E94Eb019C0762f9Bfcf9Fb1E58725BfB0e7582";

export const TOKEN_ABI = [
  "function approve(address spender,uint256 amount) returns (bool)",
  "function decimals() view returns (uint8)",
  "function balanceOf(address owner) view returns (uint256)",
  "function allowance(address owner,address spender) view returns (uint256)",
  "function symbol() view returns (string)"
];

export const ESCROW_ADDRESS = process.env.NEXT_PUBLIC_POLYGON_ESCROW_ADDRESS || "";
export const ESCROW_DEPLOYED = ESCROW_ADDRESS.length > 0;

export const ESCROW_ABI = [
  "event DealOpened(bytes32 indexed dealId, address indexed exporter, address indexed importer, uint96 amount)",
  "function openDeal(address importer,uint96 amount,uint64 exportDeadline,uint64 disputeWindow,address arbiter) returns (bytes32)",
  "function fund(bytes32 dealId)",
  "function getDeal(bytes32 dealId) view returns (address exporter,address importer,address arbiter,uint96 amount,uint64 exportDeadline,uint64 disputeWindow,uint64 shippedAt,uint64 disputedAt,uint16 resolutionBps,uint8 votes,bool importerSigned,bool exporterSigned,uint8 status)",
  "function markShipped(bytes32 dealId,bytes32 evidenceHash)",
  "function approve(bytes32 dealId)",
  "function claimAfterDeadline(bytes32 dealId)",
  "function reclaimIfNotShipped(bytes32 dealId)",
  "function cancelUnfunded(bytes32 dealId)",
  "function dispute(bytes32 dealId)",
  "function signResolution(bytes32 dealId,uint16 resolutionBps)",
  "function resolveTimeout(bytes32 dealId)",
  "function stake(uint256 amount)",
  "function unstake(uint256 amount)"
];

export const DEPLOYMENTS = {
  "polygon-amoy": {
    token: process.env.NEXT_PUBLIC_POLYGON_TOKEN_ADDRESS || DEFAULT_TOKEN_ADDRESS,
    escrow: process.env.NEXT_PUBLIC_POLYGON_ESCROW_ADDRESS || ""
  }
} as const;

export const DEPLOYMENT_ADDRESSES_MISSING = (
  Object.values(DEPLOYMENTS) as readonly { token: string; escrow: string }[]
).some((deployment) => !deployment.token || !deployment.escrow);
