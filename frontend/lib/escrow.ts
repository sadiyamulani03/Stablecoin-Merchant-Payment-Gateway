import { BrowserProvider, Contract, parseUnits, type Signer } from "ethers";
import { shortenAddress } from "./format";
import { DEPLOYMENTS, ESCROW_ABI, TOKEN_ABI, type ChainKey } from "./config";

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
  exporterBalance: bigint;
  importerBalance: bigint;
  tokenBalance: bigint;
};

export async function readEscrowDeal(
  provider: BrowserProvider,
  dealIdOrHash: string
): Promise<EscrowDeal> {
  const network = await provider.getNetwork();
  const chainKey: ChainKey = "polygon-amoy";
  const deployment = DEPLOYMENTS[chainKey];
  if (!deployment || !deployment.escrow) {
    throw new Error(`No escrow deployment for chain ${chainKey}`);
  }
  const escrow = new Contract(deployment.escrow, ESCROW_ABI, provider);
  const deal = await escrow.getDeal(dealIdOrHash);
  const token = new Contract(deployment.token ?? deployment.escrow, TOKEN_ABI, provider);
  const exporterBalance = await token.balanceOf(deal.exporter);
  const importerBalance = await token.balanceOf(deal.importer);
  const tokenBalance = await token.balanceOf(deployment.escrow);
  return {
    dealId: dealIdOrHash,
    exporter: shortenAddress(deal.exporter),
    importer: shortenAddress(deal.importer),
    arbiter: shortenAddress(deal.arbiter),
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
    exporterBalance,
    importerBalance,
    tokenBalance,
  };
}

export async function openDeal(
  signer: Signer,
  chainKey: ChainKey,
  params: {
    importer: string;
    amount: string;
    exportDeadline: string;
    disputeWindow: string;
    arbiter: string;
  }
): Promise<string> {
  const deployment = DEPLOYMENTS[chainKey];
  if (!deployment?.escrow) {
    throw new Error(`No escrow deployment for chain ${chainKey}`);
  }
  const escrow = new Contract(deployment.escrow, ESCROW_ABI, signer);
  const amount = parseUnits(params.amount, 2);
  const exportDeadline = BigInt(parseInt(params.exportDeadline) * 86400);
  const disputeWindow = BigInt(parseInt(params.disputeWindow) * 86400);
  const tx = await escrow.openDeal(
    params.importer,
    amount,
    exportDeadline,
    disputeWindow,
    params.arbiter
  );
  await tx.wait();
  return tx.hash;
}

export async function fundDeal(
  signer: Signer,
  chainKey: ChainKey,
  dealId: string
): Promise<string> {
  const deployment = DEPLOYMENTS[chainKey];
  if (!deployment?.escrow) {
    throw new Error(`No escrow deployment for chain ${chainKey}`);
  }
  const escrow = new Contract(deployment.escrow, ESCROW_ABI, signer);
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
  const deployment = DEPLOYMENTS[chainKey];
  if (!deployment?.escrow) {
    throw new Error(`No escrow deployment for chain ${chainKey}`);
  }
  const escrow = new Contract(deployment.escrow, ESCROW_ABI, signer);
  const tx = await escrow.markShipped(dealId, evidenceHash);
  await tx.wait();
  return tx.hash;
}

export async function approveDeal(
  signer: Signer,
  chainKey: ChainKey,
  dealId: string
): Promise<string> {
  const deployment = DEPLOYMENTS[chainKey];
  if (!deployment?.escrow) {
    throw new Error(`No escrow deployment for chain ${chainKey}`);
  }
  const escrow = new Contract(deployment.escrow, ESCROW_ABI, signer);
  const tx = await escrow.approve(dealId);
  await tx.wait();
  return tx.hash;
}

export async function claimAfterDeadline(
  signer: Signer,
  chainKey: ChainKey,
  dealId: string
): Promise<string> {
  const deployment = DEPLOYMENTS[chainKey];
  if (!deployment?.escrow) {
    throw new Error(`No escrow deployment for chain ${chainKey}`);
  }
  const escrow = new Contract(deployment.escrow, ESCROW_ABI, signer);
  const tx = await escrow.claimAfterDeadline(dealId);
  await tx.wait();
  return tx.hash;
}

export async function reclaimIfNotShipped(
  signer: Signer,
  chainKey: ChainKey,
  dealId: string
): Promise<string> {
  const deployment = DEPLOYMENTS[chainKey];
  if (!deployment?.escrow) {
    throw new Error(`No escrow deployment for chain ${chainKey}`);
  }
  const escrow = new Contract(deployment.escrow, ESCROW_ABI, signer);
  const tx = await escrow.reclaimIfNotShipped(dealId);
  await tx.wait();
  return tx.hash;
}

export async function cancelUnfunded(
  signer: Signer,
  chainKey: ChainKey,
  dealId: string
): Promise<string> {
  const deployment = DEPLOYMENTS[chainKey];
  if (!deployment?.escrow) {
    throw new Error(`No escrow deployment for chain ${chainKey}`);
  }
  const escrow = new Contract(deployment.escrow, ESCROW_ABI, signer);
  const tx = await escrow.cancelUnfunded(dealId);
  await tx.wait();
  return tx.hash;
}

export async function disputeDeal(
  signer: Signer,
  chainKey: ChainKey,
  dealId: string
): Promise<string> {
  const deployment = DEPLOYMENTS[chainKey];
  if (!deployment?.escrow) {
    throw new Error(`No escrow deployment for chain ${chainKey}`);
  }
  const escrow = new Contract(deployment.escrow, ESCROW_ABI, signer);
  const tx = await escrow.dispute(dealId);
  await tx.wait();
  return tx.hash;
}

export async function signResolution(
  signer: Signer,
  chainKey: ChainKey,
  dealId: string,
  resolutionBps: number
): Promise<string> {
  const deployment = DEPLOYMENTS[chainKey];
  if (!deployment?.escrow) {
    throw new Error(`No escrow deployment for chain ${chainKey}`);
  }
  const escrow = new Contract(deployment.escrow, ESCROW_ABI, signer);
  const tx = await escrow.signResolution(dealId, resolutionBps);
  await tx.wait();
  return tx.hash;
}

export async function resolveTimeout(
  signer: Signer,
  chainKey: ChainKey,
  dealId: string
): Promise<string> {
  const deployment = DEPLOYMENTS[chainKey];
  if (!deployment?.escrow) {
    throw new Error(`No escrow deployment for chain ${chainKey}`);
  }
  const escrow = new Contract(deployment.escrow, ESCROW_ABI, signer);
  const tx = await escrow.resolveTimeout(dealId);
  await tx.wait();
  return tx.hash;
}

export async function stake(
  signer: Signer,
  chainKey: ChainKey,
  amount: string
): Promise<string> {
  const deployment = DEPLOYMENTS[chainKey];
  if (!deployment?.escrow) {
    throw new Error(`No escrow deployment for chain ${chainKey}`);
  }
  const escrow = new Contract(deployment.escrow, ESCROW_ABI, signer);
  const tx = await escrow.stake(parseUnits(amount, 2));
  await tx.wait();
  return tx.hash;
}

export async function unstake(
  signer: Signer,
  chainKey: ChainKey,
  amount: string
): Promise<string> {
  const deployment = DEPLOYMENTS[chainKey];
  if (!deployment?.escrow) {
    throw new Error(`No escrow deployment for chain ${chainKey}`);
  }
  const escrow = new Contract(deployment.escrow, ESCROW_ABI, signer);
  const tx = await escrow.unstake(parseUnits(amount, 2));
  await tx.wait();
  return tx.hash;
}
