import {Contract, JsonRpcProvider, ZeroAddress, formatUnits, type Log} from "ethers";
import {getChain, type ChainConfig} from "../config/chains.js";

export const DEAL_STATUS = [
  "Unfunded",
  "Funded",
  "Shipped",
  "Disputed",
  "Settled",
  "Cancelled",
] as const;

export const ESCROW_ABI = [
  "event DealOpened(bytes32 indexed dealId,address indexed exporter,address indexed importer,address arbiter,uint96 amount,uint64 exportDeadline,uint64 disputeWindow,uint16 feeBps)",
  "event DealFunded(bytes32 indexed dealId,address indexed importer,uint96 amount)",
  "event DealShipped(bytes32 indexed dealId,address indexed exporter,bytes32 evidenceHash,uint64 shippedAt)",
  "event DealApproved(bytes32 indexed dealId,address indexed signer,bool byArbiter)",
  "event DealDisputed(bytes32 indexed dealId,address indexed raisedBy,uint64 disputedAt)",
  "event ResolutionSigned(bytes32 indexed dealId,address indexed arbiter,uint16 resolutionBps)",
  "event DealSettled(bytes32 indexed dealId,uint8 indexed finalStatus,address indexed settledBy,uint96 exporterAmount,uint96 importerAmount,uint96 feeAmount)",
  "event DealCancelled(bytes32 indexed dealId,address indexed cancelledBy)",
  "function getDeal(bytes32 dealId) view returns (address exporter,address importer,address arbiter,address treasury,uint96 amount,uint16 feeBps,uint64 exportDeadline,uint64 disputeWindow,uint64 shippedAt,uint64 disputedAt,uint16 resolutionBps,bool importerSigned,bool exporterSigned,uint8 status,bytes32 evidenceHash)",
  "function dealExists(bytes32 dealId) view returns (bool)",
] as const;

export const TOKEN_ABI = [
  "function decimals() view returns (uint8)",
  "function symbol() view returns (string)",
  "function balanceOf(address) view returns (uint256)",
] as const;

const providers = new Map<number, JsonRpcProvider>();

export function providerFor(chain: ChainConfig): JsonRpcProvider {
  const existing = providers.get(chain.chainId);
  if (existing) return existing;
  const provider = new JsonRpcProvider(chain.rpcUrl, chain.chainId, {staticNetwork: true});
  providers.set(chain.chainId, provider);
  return provider;
}

export function escrowFor(chain: ChainConfig): Contract {
  if (!chain.escrowAddress) throw new Error(`No escrow deployment for chain ${chain.chainId}`);
  return new Contract(chain.escrowAddress, ESCROW_ABI, providerFor(chain));
}

const decimalsCache = new Map<string, number>();

export async function readTokenDecimals(chain: ChainConfig): Promise<number> {
  if (!chain.tokenAddress) throw new Error(`No token deployment for chain ${chain.chainId}`);
  const cached = decimalsCache.get(chain.tokenAddress);
  if (cached !== undefined) return cached;
  const decimals = Number(await new Contract(chain.tokenAddress, TOKEN_ABI, providerFor(chain)).decimals());
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 36) {
    throw new Error(`Unexpected token decimals (${String(decimals)}) on chain ${chain.chainId}`);
  }
  decimalsCache.set(chain.tokenAddress, decimals);
  return decimals;
}

export type OnchainDeal = {
  dealId: string;
  exporter: string;
  importer: string;
  arbiter: string;
  treasury: string;
  amountRaw: string;
  amount: string;
  feeBps: number;
  exportDeadline: number;
  disputeWindow: number;
  shippedAt: number;
  disputedAt: number;
  resolutionBps: number;
  importerSigned: boolean;
  exporterSigned: boolean;
  status: number;
  statusName: string;
  evidenceHash: string;
  tokenDecimals: number;
};

export function normaliseDeal(dealId: string, raw: any, decimals: number): OnchainDeal {
  return {
    dealId,
    exporter: String(raw.exporter),
    importer: String(raw.importer),
    arbiter: String(raw.arbiter),
    treasury: String(raw.treasury),
    amountRaw: BigInt(raw.amount).toString(),
    amount: formatUnits(BigInt(raw.amount), decimals),
    feeBps: Number(raw.feeBps),
    exportDeadline: Number(raw.exportDeadline),
    disputeWindow: Number(raw.disputeWindow),
    shippedAt: Number(raw.shippedAt),
    disputedAt: Number(raw.disputedAt),
    resolutionBps: Number(raw.resolutionBps),
    importerSigned: Boolean(raw.importerSigned),
    exporterSigned: Boolean(raw.exporterSigned),
    status: Number(raw.status),
    statusName: DEAL_STATUS[Number(raw.status)] ?? "Unknown",
    evidenceHash: String(raw.evidenceHash),
    tokenDecimals: decimals,
  };
}

export function isKnownDeal(raw: any): boolean {
  const exporter = String(raw?.exporter ?? "");
  return exporter !== "" && exporter !== ZeroAddress;
}

export async function getOnchainDeal(
  chain: ChainConfig,
  dealId: string,
  blockTag?: number,
): Promise<OnchainDeal | null> {
  const contract = escrowFor(chain);
  const raw = await contract.getDeal(dealId, blockTag === undefined ? {} : {blockTag});
  if (!isKnownDeal(raw)) return null;
  const decimals = await readTokenDecimals(chain);
  return normaliseDeal(dealId, raw, decimals);
}

export async function queryDealLogs(
  chain: ChainConfig,
  fromBlock: number,
  toBlock: number,
): Promise<Log[]> {
  const contract = escrowFor(chain);
  const logs = await contract.queryFilter("*", fromBlock, toBlock);
  return logs.filter((log) => "args" in log) as Log[];
}
