import {Contract, JsonRpcProvider, Wallet, formatUnits} from "ethers";
import {getChain, type ChainKey} from "../config/chains.js";

const tokenAbi = ["function decimals() view returns (uint8)","function approve(address,uint256) returns (bool)","function balanceOf(address) view returns (uint256)"];
const escrowAbi = [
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

const tokenDecimalsCache = new Map<string, number>();

/// Decimals are immutable per token deployment, so the read is cached per chain + address. The
/// escrow stores raw base units, which only mean something relative to the token's own scale.
async function readTokenDecimals(chainKey: ChainKey, provider: JsonRpcProvider) {
  const chain = getChain(chainKey);
  if (!chain.tokenAddress) throw new Error(`Token address missing for ${chainKey}`);
  const cacheKey = `${chainKey}:${chain.tokenAddress}`;
  const cached = tokenDecimalsCache.get(cacheKey);
  if (cached !== undefined) return cached;
  const decimals = Number(await new Contract(chain.tokenAddress, tokenAbi, provider).decimals());
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 36)
    throw new Error(`Unexpected token decimals (${String(decimals)}) for ${chainKey}`);
  tokenDecimalsCache.set(cacheKey, decimals);
  return decimals;
}

export function chainContext(chainKey: string) {
  const chain = getChain(chainKey);
  const provider = new JsonRpcProvider(chain.rpcUrl, chain.chainId, {staticNetwork:true});
  const wallet = chain.privateKey ? new Wallet(chain.privateKey, provider) : null;
  const escrow = chain.escrowAddress && wallet ? new Contract(chain.escrowAddress, escrowAbi, wallet) : null;
  const token = chain.tokenAddress && wallet ? new Contract(chain.tokenAddress, tokenAbi, wallet) : null;
  return {chain, provider, wallet, escrow, token};
}

export async function getOnchainDeal(chainKey: ChainKey, dealId: string) {
  const ctx = chainContext(chainKey);
  if (!ctx.chain.escrowAddress) throw new Error(`TradeEscrow address missing for ${chainKey}`);
  const contract = new Contract(ctx.chain.escrowAddress, escrowAbi, ctx.provider);
  const deal = await contract.getDeal(dealId);
  const decimals = await readTokenDecimals(chainKey, ctx.provider);
  return {
    exporter:deal.exporter as string,
    importer:deal.importer as string,
    arbiter:deal.arbiter as string,
    amount:formatUnits(deal.amount,decimals),
    exportDeadline:Number(deal.exportDeadline),
    disputeWindow:Number(deal.disputeWindow),
    shippedAt:Number(deal.shippedAt),
    disputedAt:Number(deal.disputedAt),
    resolutionBps:Number(deal.resolutionBps),
    votes:Number(deal.votes),
    importerSigned:Boolean(deal.importerSigned),
    exporterSigned:Boolean(deal.exporterSigned),
    status:Number(deal.status)
  };
}
