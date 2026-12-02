import {
  BrowserProvider,
  Contract,
  Interface,
  ZeroAddress,
  ZeroHash,
  formatUnits,
  hexlify,
  id,
  parseUnits,
  randomBytes,
  type Signer
} from "ethers";
import { shortenAddress } from "./format";
import { WalletError, describeWalletError } from "./wallet";
import {
  DEFAULT_CHAIN,
  DEPLOYMENTS,
  ESCROW_ABI,
  TOKEN_ABI,
  type ChainKey
} from "./config";

const SECONDS_PER_DAY = 86400;

export type EscrowDeal = {
  dealId: string;
  exporter: string;
  importer: string;
  arbiter: string;
  treasury: string;
  amount: bigint;
  feeBps: number;
  exportDeadline: bigint;
  disputeWindow: bigint;
  shippedAt: bigint;
  disputedAt: bigint;
  resolutionBps: number;
  importerSigned: boolean;
  exporterSigned: boolean;
  status: number;
  evidenceHash: string;
  tokenDecimals: number;
  exporterAddress: string;
  importerAddress: string;
  arbiterAddress: string;
};

export type WalletBalance = {balance: bigint; decimals: number; readFailed: boolean};

type ContractRunner = Signer | BrowserProvider;

function escrowFor(chainKey: ChainKey, runner: ContractRunner): Contract {
  const address = DEPLOYMENTS[chainKey].escrow;
  if (!address) throw new Error(`No escrow deployment for chain ${chainKey}`);
  return new Contract(address, ESCROW_ABI, runner);
}

const decimalsCache = new Map<string, number>();

export async function readTokenDecimals(chainKey: ChainKey, runner: ContractRunner): Promise<number> {
  const address = DEPLOYMENTS[chainKey].token;
  if (!address) throw new Error(`No token deployment for chain ${chainKey}`);
  const cached = decimalsCache.get(address);
  if (cached !== undefined) return cached;
  const decimals = Number(await new Contract(address, TOKEN_ABI, runner).decimals());
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 36) {
    throw new Error(`The token at ${address} reported unexpected decimals (${decimals}).`);
  }
  decimalsCache.set(address, decimals);
  return decimals;
}

export async function readWalletBalance(provider: BrowserProvider, account: string): Promise<WalletBalance> {
  const tokenAddress = DEPLOYMENTS[DEFAULT_CHAIN].token;
  if (!tokenAddress) return {balance: BigInt(0), decimals: 0, readFailed: true};
  try {
    const decimals = await readTokenDecimals(DEFAULT_CHAIN, provider);
    const balance = (await new Contract(tokenAddress, TOKEN_ABI, provider).balanceOf(account)) as bigint;
    return {balance, decimals, readFailed: false};
  } catch {
    return {balance: BigInt(0), decimals: 0, readFailed: true};
  }
}

export function deadlineFromDays(days: string, nowSeconds: number = Math.floor(Date.now() / 1000)): bigint {
  const value = Number(days);
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error("The export deadline must be a positive number of days.");
  }
  return BigInt(Math.round(nowSeconds + value * SECONDS_PER_DAY));
}

export function windowFromDays(days: string): bigint {
  const value = Number(days);
  if (!Number.isFinite(value) || value < 0) {
    throw new Error("The dispute window must be zero or more days.");
  }
  return BigInt(Math.round(value * SECONDS_PER_DAY));
}

export function dealIdFromLogs(
  logs: readonly unknown[],
  contractInterface: {parseLog(log: unknown): {name?: string | null; args?: unknown} | null}
): string {
  for (const log of logs) {
    try {
      const parsed = contractInterface.parseLog(log);
      const args = parsed?.args as {dealId?: unknown} | undefined;
      if (parsed?.name === "DealOpened" && args?.dealId) return String(args.dealId);
    } catch {
      continue;
    }
  }
  return "";
}

export async function readEscrowDeal(
  provider: BrowserProvider,
  dealIdOrHash: string,
  chainKey: ChainKey = DEFAULT_CHAIN
): Promise<EscrowDeal | null> {
  const escrow = escrowFor(chainKey, provider);
  const deal = await escrow.getDeal(dealIdOrHash);
  if (!deal || String(deal.exporter).toLowerCase() === ZeroAddress) return null;
  const decimals = await readTokenDecimals(chainKey, provider);
  return {
    dealId: dealIdOrHash,
    exporter: shortenAddress(deal.exporter),
    importer: shortenAddress(deal.importer),
    arbiter: shortenAddress(deal.arbiter),
    treasury: deal.treasury,
    exporterAddress: deal.exporter,
    importerAddress: deal.importer,
    arbiterAddress: deal.arbiter,
    amount: deal.amount.toBigInt(),
    feeBps: deal.feeBps.toNumber(),
    exportDeadline: deal.exportDeadline.toBigInt(),
    disputeWindow: deal.disputeWindow.toBigInt(),
    shippedAt: deal.shippedAt.toBigInt(),
    disputedAt: deal.disputedAt.toBigInt(),
    resolutionBps: deal.resolutionBps.toNumber(),
    importerSigned: deal.importerSigned,
    exporterSigned: deal.exporterSigned,
    status: deal.status.toNumber(),
    evidenceHash: String(deal.evidenceHash),
    tokenDecimals: decimals
  };
}

export async function openDeal(
  signer: Signer,
  chainKey: ChainKey,
  params: {
    importer: string;
    amount: string;
    exportDeadlineDays: string;
    disputeWindowDays: string;
    arbiter: string;
  }
): Promise<{txHash: string; dealId: string}> {
  const escrow = escrowFor(chainKey, signer);
  const decimals = await readTokenDecimals(chainKey, signer);
  const salt = hexlify(randomBytes(32));
  const tx = await escrow.openDeal(
    params.importer,
    parseUnits(params.amount, decimals),
    deadlineFromDays(params.exportDeadlineDays),
    windowFromDays(params.disputeWindowDays),
    params.arbiter,
    salt
  );
  const receipt = await tx.wait();
  return {txHash: tx.hash, dealId: dealIdFromLogs(receipt?.logs ?? [], escrow.interface)};
}

export async function approveTokenForDeal(
  signer: Signer,
  chainKey: ChainKey,
  dealId: string
): Promise<{txHash: string; skipped: boolean}> {
  const escrow = escrowFor(chainKey, signer);
  const tokenAddress = DEPLOYMENTS[chainKey].token;
  if (!tokenAddress) throw new Error(`No token deployment for chain ${chainKey}`);
  const escrowAddress = await escrow.getAddress();
  const {amount} = await escrow.getDeal(dealId);
  const token = new Contract(tokenAddress, TOKEN_ABI, signer);
  const owner = await signer.getAddress();
  const allowance = (await token.allowance(owner, escrowAddress)) as bigint;
  if (allowance >= amount) return {txHash: "", skipped: true};
  const tx = await token.approve(escrowAddress, amount);
  await tx.wait();
  return {txHash: tx.hash, skipped: false};
}

export async function fundDeal(signer: Signer, chainKey: ChainKey, dealId: string): Promise<string> {
  const tx = await escrowFor(chainKey, signer).fund(dealId);
  await tx.wait();
  return tx.hash;
}

export async function markShipped(
  signer: Signer,
  chainKey: ChainKey,
  dealId: string,
  evidenceReference: string
): Promise<string> {
  const evidence = evidenceReference.trim() ? id(evidenceReference.trim()) : ZeroHash;
  const tx = await escrowFor(chainKey, signer).markShipped(dealId, evidence);
  await tx.wait();
  return tx.hash;
}

export async function approveDeal(signer: Signer, chainKey: ChainKey, dealId: string): Promise<string> {
  const tx = await escrowFor(chainKey, signer).approve(dealId);
  await tx.wait();
  return tx.hash;
}

export async function claimAfterDeadline(signer: Signer, chainKey: ChainKey, dealId: string): Promise<string> {
  const tx = await escrowFor(chainKey, signer).claimAfterDeadline(dealId);
  await tx.wait();
  return tx.hash;
}

export async function reclaimIfNotShipped(signer: Signer, chainKey: ChainKey, dealId: string): Promise<string> {
  const tx = await escrowFor(chainKey, signer).reclaimIfNotShipped(dealId);
  await tx.wait();
  return tx.hash;
}

export async function cancelUnfunded(signer: Signer, chainKey: ChainKey, dealId: string): Promise<string> {
  const tx = await escrowFor(chainKey, signer).cancelUnfunded(dealId);
  await tx.wait();
  return tx.hash;
}

export async function disputeDeal(signer: Signer, chainKey: ChainKey, dealId: string): Promise<string> {
  const tx = await escrowFor(chainKey, signer).dispute(dealId);
  await tx.wait();
  return tx.hash;
}

export async function resolveDispute(
  signer: Signer,
  chainKey: ChainKey,
  dealId: string,
  importerShareBps: number
): Promise<string> {
  if (!Number.isInteger(importerShareBps) || importerShareBps < 0 || importerShareBps > 10_000) {
    throw new Error("The importer share must be between 0 and 10000 basis points.");
  }
  const tx = await escrowFor(chainKey, signer).resolve(dealId, importerShareBps);
  await tx.wait();
  return tx.hash;
}

export async function resolveTimeout(signer: Signer, chainKey: ChainKey, dealId: string): Promise<string> {
  const tx = await escrowFor(chainKey, signer).resolveTimeout(dealId);
  await tx.wait();
  return tx.hash;
}

/// Testnet faucet: MockDDSC.mint is deliberately unrestricted.
export async function mintTestTokens(
  signer: Signer,
  chainKey: ChainKey,
  to: string,
  humanAmount = "1000"
): Promise<string> {
  const tokenAddress = DEPLOYMENTS[chainKey].token;
  if (!tokenAddress) throw new Error(`No token deployment for chain ${chainKey}`);
  const decimals = await readTokenDecimals(chainKey, signer);
  const token = new Contract(tokenAddress, TOKEN_ABI, signer);
  const tx = await token.mint(to, parseUnits(humanAmount, decimals));
  await tx.wait();
  return tx.hash;
}

const REVERT_MESSAGES: Record<string, string> = {
  DealNotFound: "This deal does not exist on chain.",
  WrongStatus: "The deal is not in a state that allows this action. Refresh and check its status.",
  NotImporter: "Only the importer can do this.",
  NotExporter: "Only the exporter can do this.",
  NotArbiter: "Only the arbiter can do this.",
  NotParticipant: "Your wallet is not a party to this deal.",
  Expired: "The deadline for this action has passed.",
  NotExpired: "This is not available yet.",
  WindowClosed: "The dispute window has closed.",
  TimeoutNotReached: "The timeout has not been reached yet.",
  DealExists: "An identical deal already exists.",
  AmountZero: "The amount must be greater than zero.",
  PartiesNotDistinct: "Exporter, importer and arbiter must be three different addresses.",
  ResolutionTooHigh: "The resolution must be between 0 and 10000 basis points.",
  TransferAmountMismatch: "This token takes a fee on transfer, so it cannot be escrowed.",
  NothingToSettle: "This deal has already been settled.",
  EnforcedPause: "New deals are paused by the contract owner. Existing deals can still settle.",
  ReentrancyGuardReentrantCall: "The transaction was blocked by the reentrancy guard."
};

/// Decodes a custom error or require string from a failed transaction instead of showing
/// MetaMask's generic "execution reverted".
export function describeContractError(error: unknown): string {
  // Read-only calls never reach the contract when the wallet is locked, on the wrong account or the
  // user rejects the prompt, so map those first instead of letting ethers's text through.
  if (error instanceof WalletError) return describeWalletError(error);
  const code = (error as {code?: unknown})?.code;
  if (typeof code === "number") {
    if (code === 4001 || code === 4900 || code === 4901 || code === 4902 || code === -32002) {
      return describeWalletError(error);
    }
  }

  const candidate = error as {data?: unknown; error?: {data?: unknown}; message?: string; reason?: string};
  const data = typeof candidate?.data === "string" ? candidate.data : candidate?.error?.data;
  if (typeof data === "string" && data.startsWith("0x") && data.length >= 10) {
    try {
      const parsed = new Interface(ESCROW_ABI).parseError(data);
      if (parsed) {
        const message = REVERT_MESSAGES[parsed.name];
        if (message) return message;
      }
    } catch {
      // Not one of our errors.
    }
  }
  if (candidate?.reason) return candidate.reason;
  if (typeof candidate?.message === "string" && /execution reverted|CALL_EXCEPTION/i.test(candidate.message)) {
    const match = /reverted with reason string '([^']+)'/.exec(candidate.message);
    if (match) return match[1];
    return "The contract rejected this transaction. Refresh the deal and check that the action is still available.";
  }
  if (code === "ACTION_REJECTED") return "You rejected the request in your wallet.";
  if (code === "INSUFFICIENT_FUNDS") {
    return "Your wallet does not have enough native gas token for this transaction.";
  }
  if (code === "NETWORK_ERROR") return "Could not reach Polygon Amoy. Check your connection and try again.";
  return "The transaction could not be completed. Refresh the deal and try again.";
}

export function formatDealAmount(amount: bigint, decimals: number, symbol: string): string {
  return `${formatUnits(amount, decimals)} ${symbol}`;
}
