import type {Log} from "ethers";
import {prisma} from "../lib/prisma.js";
import type {ChainConfig} from "../config/chains.js";
import {escrowFor, providerFor, readTokenDecimals, normaliseDeal, isKnownDeal, DEAL_STATUS} from "./chain.js";

export type IndexerOptions = {
  confirmations: number;
  pollMs: number;
  logger?: {info: (msg: string, ...args: unknown[]) => void; warn: (msg: string, ...args: unknown[]) => void; error: (msg: string, ...args: unknown[]) => void};
};

function serialiseArgs(args: Record<string, unknown>): Record<string, string | number | boolean> {
  const out: Record<string, string | number | boolean> = {};
  for (const [key, value] of Object.entries(args)) {
    if (typeof value === "bigint") out[key] = value.toString();
    else if (typeof value === "number" || typeof value === "boolean" || typeof value === "string") out[key] = value;
    else out[key] = String(value);
  }
  return out;
}

/// Reads TradeEscrow events with a confirmation lag, stores them with their block hash, and
/// refuses to advance past a block whose hash no longer matches (reorg). A restart resumes from
/// the persisted cursor, so no event is missed and none is applied twice (upsert by tx+log).
export class DealIndexer {
  private timer: NodeJS.Timeout | null = null;
  private busy = false;
  private stopped = false;

  constructor(
    private readonly chain: ChainConfig,
    private readonly options: IndexerOptions,
  ) {}

  async start(): Promise<void> {
    await this.tick();
    this.timer = setInterval(() => {
      void this.tick();
    }, this.options.pollMs);
    this.timer.unref?.();
  }

  stop(): void {
    this.stopped = true;
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  async tick(): Promise<void> {
    if (this.busy || this.stopped) return;
    this.busy = true;
    try {
      await this.sync();
    } catch (error) {
      this.options.logger?.warn(
        "Indexer tick failed for chain %d: %s",
        this.chain.chainId,
        error instanceof Error ? error.message : String(error),
      );
    } finally {
      this.busy = false;
    }
  }

  private async cursor() {
    return prisma.indexerCursor.findUnique({where: {chainId: this.chain.chainId}});
  }

  async sync(): Promise<{from: number; to: number; events: number} | null> {
    const provider = providerFor(this.chain);
    const latest = await provider.getBlockNumber();
    const safe = latest - this.options.confirmations;
    if (safe < Math.max(this.chain.startBlock, 0)) return null;

    const cursor = await this.cursor();
    let from = cursor ? cursor.lastBlock + 1 : this.chain.startBlock;

    if (cursor && cursor.lastBlockHash) {
      const storedBlock = await provider.getBlock(cursor.lastBlock);
      if (!storedBlock || storedBlock.hash !== cursor.lastBlockHash) {
        this.options.logger?.warn(
          "Reorg detected on chain %d at block %d; rewinding.",
          this.chain.chainId,
          cursor.lastBlock,
        );
        await prisma.dealEvent.deleteMany({
          where: {chainId: this.chain.chainId, blockNumber: {gte: cursor.lastBlock}},
        });
        from = Math.max(this.chain.startBlock, cursor.lastBlock - 1);
      }
    }

    if (from > safe) return null;

    const contract = escrowFor(this.chain);
    const logs = (await contract.queryFilter("*", from, safe)) as Log[];
    const touched = new Set<string>();
    let count = 0;

    for (const log of logs) {
      let parsed;
      try {
        parsed = contract.interface.parseLog({topics: [...log.topics], data: log.data});
      } catch {
        continue;
      }
      if (!parsed) continue;
      const args = parsed.args as unknown as Record<string, unknown>;
      const dealId = String(args.dealId ?? "");
      if (!/^0x[0-9a-fA-F]{64}$/.test(dealId)) continue;

      const id = `${log.transactionHash}-${log.index}`;
      const blockHash = log.blockHash ?? "";
      const existing = await prisma.dealEvent.findUnique({where: {id}, select: {blockHash: true}});
      if (existing && existing.blockHash !== blockHash) {
        // Same position, different chain history: drop this and every later event.
        await prisma.dealEvent.deleteMany({
          where: {chainId: this.chain.chainId, blockNumber: {gte: log.blockNumber}},
        });
      }

      await prisma.dealEvent.upsert({
        where: {id},
        create: {
          id,
          chainId: this.chain.chainId,
          dealId,
          name: parsed.name,
          blockNumber: log.blockNumber,
          blockHash,
          txHash: log.transactionHash,
          logIndex: log.index,
          args: serialiseArgs(args),
        },
        update: {blockHash},
      });
      touched.add(dealId);
      count++;
    }

    const decimals = await readTokenDecimals(this.chain);
    for (const dealId of touched) {
      const raw = await contract.getDeal(dealId, {blockTag: safe});
      if (!isKnownDeal(raw)) continue;
      const deal = normaliseDeal(dealId, raw, decimals);
      await prisma.deal.upsert({
        where: {dealId},
        create: {
          dealId,
          chainId: this.chain.chainId,
          exporter: deal.exporter.toLowerCase(),
          importer: deal.importer.toLowerCase(),
          arbiter: deal.arbiter.toLowerCase(),
          treasury: deal.treasury.toLowerCase(),
          amountRaw: deal.amountRaw,
          feeBps: deal.feeBps,
          exportDeadline: deal.exportDeadline,
          disputeWindow: deal.disputeWindow,
          shippedAt: deal.shippedAt,
          disputedAt: deal.disputedAt,
          resolutionBps: deal.resolutionBps,
          status: deal.status,
          statusName: DEAL_STATUS[deal.status] ?? "Unknown",
          evidenceHash: deal.evidenceHash,
          lastBlock: safe,
        },
        update: {
          exporter: deal.exporter.toLowerCase(),
          importer: deal.importer.toLowerCase(),
          arbiter: deal.arbiter.toLowerCase(),
          treasury: deal.treasury.toLowerCase(),
          amountRaw: deal.amountRaw,
          feeBps: deal.feeBps,
          exportDeadline: deal.exportDeadline,
          disputeWindow: deal.disputeWindow,
          shippedAt: deal.shippedAt,
          disputedAt: deal.disputedAt,
          resolutionBps: deal.resolutionBps,
          status: deal.status,
          statusName: DEAL_STATUS[deal.status] ?? "Unknown",
          evidenceHash: deal.evidenceHash,
          lastBlock: safe,
        },
      });
    }

    const safeBlock = await provider.getBlock(safe);
    await prisma.indexerCursor.upsert({
      where: {chainId: this.chain.chainId},
      create: {chainId: this.chain.chainId, lastBlock: safe, lastBlockHash: safeBlock?.hash ?? ""},
      update: {lastBlock: safe, lastBlockHash: safeBlock?.hash ?? ""},
    });

    if (count > 0) this.options.logger?.info("Indexed %d events up to block %d", count, safe);
    return {from, to: safe, events: count};
  }
}
