import { BrowserProvider, Contract, ZeroHash, id, parseUnits, type Signer } from "ethers";
import { shortenAddress } from "./format";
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
  amount: bigint;
  exportDeadline: bigint;
  disputeWindow: bigint;
  shippedAt: bigint;
  disputedAt: bigint;
  resolutionBps: number;
  votes: number;
  importerSigned: boolean;
  exporterSigned: boolean;
  status: number;
  tokenBalance: bigint;
  /// Read from the token contract, so amounts are never scaled by an assumed 2 or 6.
  tokenDecimals: number;
  /// True when the token balance or decimals could not be read on chain. The deal card shows
  /// “—” for the token-denominated fields instead of a made-up number.
  tokenReadFailed: boolean;
  exporterAddress: string;
  importerAddress: string;
  arbiterAddress: string;
};

export type WalletBalance = {
  /// Raw base-unit balance from balanceOf.
  balance: bigint;
  /// Live decimals from the token contract.
  decimals: number;
  /// True when the balance or decimals could not be read on chain.
  readFailed: boolean;
};

/// Reads the connected wallet's token balance and the token's live decimals in one call.
/// On failure it returns safe zeros with readFailed set, so the balance card can show
/// "—" instead of fabricating a number or crashing.
export async function readWalletBalance(
  provider: BrowserProvider,
  account: string
): Promise<WalletBalance> {
  const deployment = DEPLOYMENTS[DEFAULT_CHAIN];
  if (!deployment.token) {
    return { balance: BigInt(0), decimals: 0, readFailed: true };
  }
  let decimals = 0;
  let balance = BigInt(0);
  let readFailed = false;
  try {
    decimals = await readTokenDecimals(DEFAULT_CHAIN, provider);
  } catch (error) {
    readFailed = true;
  }
  if (!readFailed) {
    try {
      balance = await (new Contract(deployment.token, TOKEN_ABI, provider).balanceOf(
        account
      )) as bigint;
    } catch (error) {
      readFailed = true;
    }
  }
  return { balance, decimals, readFailed };
}

type ContractRunner = Signer | BrowserProvider;

function escrowFor(chainKey: ChainKey, runner: ContractRunner): Contract {
  const address = DEPLOYMENTS[chainKey].escrow;
  if (!address) {
    throw new Error(`No escrow deployment for chain ${chainKey}`);
  }
  return new Contract(address, ESCROW_ABI, runner);
}

const tokenDecimalsCache = new Map<string, number>();

/// Amounts are stored as raw base units, so their human value depends entirely on the token's own
/// scale. Decimals are read from the contract (and cached per address) instead of being assumed.
export async function readTokenDecimals(
  chainKey: ChainKey,
  runner: ContractRunner
): Promise<number> {
  const address = DEPLOYMENTS[chainKey].token;
  if (!address) {
    throw new Error(`No token deployment for chain ${chainKey}`);
  }
  const cached = tokenDecimalsCache.get(address);
  if (cached !== undefined) return cached;
  const decimals = Number(await new Contract(address, TOKEN_ABI, runner).decimals());
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 36) {
    throw new Error(`The token at ${address} reported unexpected decimals (${decimals}).`);
  }
  tokenDecimalsCache.set(address, decimals);
  return decimals;
}

/// The contract stores and compares an absolute Unix timestamp, so a human-facing
/// number of days has to be added to the current time before it is sent.
export function deadlineFromDays(
  days: string,
  nowSeconds: number = Math.floor(Date.now() / 1000)
): bigint {
  const value = Number(days);
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error("The export deadline must be a positive number of days.");
  }
  return BigInt(Math.round(nowSeconds + value * SECONDS_PER_DAY));
}

/// A dispute window is a duration, not a point in time, so it is sent as-is.
export function windowFromDays(days: string): bigint {
  const value = Number(days);
  if (!Number.isFinite(value) || value < 0) {
    throw new Error("The dispute window must be zero or more days.");
  }
  return BigInt(Math.round(value * SECONDS_PER_DAY));
}

type LogParser = {
  parseLog(log: never): { name?: string | null; args?: unknown } | null;
};

/// openDeal only returns the transaction, so the new deal ID is read back from its
/// DealOpened event. Logs from other emitters are skipped rather than fatal.
export function dealIdFromLogs(logs: readonly unknown[], iface: LogParser): string {
  for (const log of logs) {
    let parsed: ReturnType<LogParser["parseLog"]>;
    try {
      parsed = iface.parseLog(log as never);
    } catch {
      continue; // Not an event this contract declared.
    }
    const decoded = parsed?.args as { dealId?: unknown } | undefined;
    if (parsed?.name === "DealOpened" && decoded?.dealId) {
      return String(decoded.dealId);
    }
  }
  return "";
}

export async function readEscrowDeal(
  provider: BrowserProvider,
  dealIdOrHash: string
): Promise<EscrowDeal> {
  const deployment = DEPLOYMENTS[DEFAULT_CHAIN];
  const escrow = escrowFor(DEFAULT_CHAIN, provider);
  const deal = await escrow.getDeal(dealIdOrHash);
  let tokenDecimals = 0;
  let tokenBalance = BigInt(0);
  let tokenReadFailed = false;
  try {
    tokenDecimals = await readTokenDecimals(DEFAULT_CHAIN, provider);
  } catch (error) {
    tokenReadFailed = true;
  }
  if (!tokenReadFailed && deployment.token) {
    try {
      tokenBalance = await (new Contract(deployment.token, TOKEN_ABI, provider).balanceOf(
        deployment.escrow
      )) as bigint;
    } catch (error) {
      tokenReadFailed = true;
    }
  }

  return {
    dealId: dealIdOrHash,
    exporter: shortenAddress(deal.exporter),
    importer: shortenAddress(deal.importer),
    arbiter: shortenAddress(deal.arbiter),
    exporterAddress: deal.exporter,
    importerAddress: deal.importer,
    arbiterAddress: deal.arbiter,
    amount: deal.amount,
    exportDeadline: deal.exportDeadline.toBigInt(),
    disputeWindow: deal.disputeWindow.toBigInt(),
    shippedAt: deal.shippedAt.toBigInt(),
    disputedAt: deal.disputedAt.toBigInt(),
    resolutionBps: deal.resolutionBps.toNumber(),
    votes: deal.votes.toNumber(),
    importerSigned: deal.importerSigned,
    exporterSigned: deal.exporterSigned,
    status: deal.status.toNumber(),
    tokenBalance,
    tokenDecimals,
    tokenReadFailed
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
): Promise<{ txHash: string; dealId: string }> {
  const escrow = escrowFor(chainKey, signer);
  const tx = await escrow.openDeal(
    params.importer,
    parseUnits(params.amount, await readTokenDecimals(chainKey, signer)),
    deadlineFromDays(params.exportDeadlineDays),
    windowFromDays(params.disputeWindowDays),
    params.arbiter
  );
  const receipt = await tx.wait();
  return {
    txHash: tx.hash,
    dealId: dealIdFromLogs(receipt?.logs ?? [], escrow.interface)
  };
}

export async function fundDeal(
  signer: Signer,
  chainKey: ChainKey,
  dealId: string
): Promise<string> {
  const escrow = escrowFor(chainKey, signer);
  const tokenAddress = DEPLOYMENTS[chainKey].token;
  if (!tokenAddress) {
    throw new Error(`No token deployment for chain ${chainKey}`);
  }

  // fund() pulls the deal amount with transferFrom, so approve the escrow first.
  const escrowAddress = await escrow.getAddress();
  const { amount } = await escrow.getDeal(dealId);
  const token = new Contract(tokenAddress, TOKEN_ABI, signer);
  const allowance: bigint = await token.allowance(await signer.getAddress(), escrowAddress);
  if (allowance < amount) {
    await (await token.approve(escrowAddress, amount)).wait();
  }

  const tx = await escrow.fund(dealId);
  await tx.wait();
  return tx.hash;
}

export async function markShipped(
  signer: Signer,
  chainKey: ChainKey,
  dealId: string,
  evidenceHash: string
): Promise<string> {
  const escrow = escrowFor(chainKey, signer);
  const evidence = evidenceHash.trim() ? id(evidenceHash.trim()) : ZeroHash;
  const tx = await escrow.markShipped(dealId, evidence);
  await tx.wait();
  return tx.hash;
}

export async function approveDeal(
  signer: Signer,
  chainKey: ChainKey,
  dealId: string
): Promise<string> {
  const tx = await escrowFor(chainKey, signer).approve(dealId);
  await tx.wait();
  return tx.hash;
}

export async function claimAfterDeadline(
  signer: Signer,
  chainKey: ChainKey,
  dealId: string
): Promise<string> {
  const tx = await escrowFor(chainKey, signer).claimAfterDeadline(dealId);
  await tx.wait();
  return tx.hash;
}

export async function reclaimIfNotShipped(
  signer: Signer,
  chainKey: ChainKey,
  dealId: string
): Promise<string> {
  const tx = await escrowFor(chainKey, signer).reclaimIfNotShipped(dealId);
  await tx.wait();
  return tx.hash;
}

export async function cancelUnfunded(
  signer: Signer,
  chainKey: ChainKey,
  dealId: string
): Promise<string> {
  const tx = await escrowFor(chainKey, signer).cancelUnfunded(dealId);
  await tx.wait();
  return tx.hash;
}

export async function disputeDeal(
  signer: Signer,
  chainKey: ChainKey,
  dealId: string
): Promise<string> {
  const tx = await escrowFor(chainKey, signer).dispute(dealId);
  await tx.wait();
  return tx.hash;
}

export async function signResolution(
  signer: Signer,
  chainKey: ChainKey,
  dealId: string,
  resolutionBps: number
): Promise<string> {
  const tx = await escrowFor(chainKey, signer).signResolution(dealId, resolutionBps);
  await tx.wait();
  return tx.hash;
}

export async function resolveTimeout(
  signer: Signer,
  chainKey: ChainKey,
  dealId: string
): Promise<string> {
  const tx = await escrowFor(chainKey, signer).resolveTimeout(dealId);
  await tx.wait();
  return tx.hash;
}

export async function stake(
  signer: Signer,
  chainKey: ChainKey,
  amount: string
): Promise<string> {
  const decimals = await readTokenDecimals(chainKey, signer);
  const tx = await escrowFor(chainKey, signer).stake(parseUnits(amount, decimals));
  await tx.wait();
  return tx.hash;
}

export async function unstake(
  signer: Signer,
  chainKey: ChainKey,
  amount: string
): Promise<string> {
  const decimals = await readTokenDecimals(chainKey, signer);
  const tx = await escrowFor(chainKey, signer).unstake(parseUnits(amount, decimals));
  await tx.wait();
  return tx.hash;
}
