import dotenv from "dotenv";
dotenv.config({path: process.env.ENV_FILE || "../.env"});
dotenv.config();

export const CHAINS = {
  "polygon-amoy": {
    key: "polygon-amoy", name: "Polygon Amoy", chainId: 80002,
    rpcUrl: process.env.POLYGON_AMOY_RPC_URL || "https://rpc-amoy.polygon.technology/",
    explorer: "https://amoy.polygonscan.com/", nativeCurrency: "POL",
    tokenAddress: process.env.POLYGON_AMOY_TOKEN_ADDRESS || "",
    escrowAddress: process.env.POLYGON_AMOY_ESCROW_ADDRESS || "",
    privateKey: process.env.POLYGON_AMOY_PRIVATE_KEY || ""
  }
} as const;

export type ChainKey = keyof typeof CHAINS;
export function getChain(value: unknown): (typeof CHAINS)[ChainKey] {
  const fallback = (process.env.DEFAULT_CHAIN || "polygon-amoy") as ChainKey;
  const key = value === undefined || value === null || value === "" ? fallback : value;
  if (typeof key !== "string" || !(key in CHAINS)) throw new Error("Unsupported chain. Use polygon-amoy.");
  return CHAINS[key as ChainKey];
}
