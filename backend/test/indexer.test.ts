import {describe, it, expect, vi, beforeEach} from "vitest";

const db = vi.hoisted(() => ({
  cursors: new Map<number, {chainId: number; lastBlock: number; lastBlockHash: string}>(),
  events: new Map<string, any>(),
  prisma: {
    indexerCursor: {
      findUnique: vi.fn(),
      upsert: vi.fn(),
    },
    dealEvent: {
      findUnique: vi.fn(),
      upsert: vi.fn(),
      deleteMany: vi.fn(),
    },
    deal: {upsert: vi.fn()},
  },
}));

vi.mock("../src/lib/prisma.js", () => ({
  prisma: {
    indexerCursor: {
      findUnique: async ({where}: any) => db.cursors.get(where.chainId) ?? null,
      upsert: async ({where, create, update}: any) => {
        const value = {...(db.cursors.get(where.chainId) ?? create), ...update};
        db.cursors.set(where.chainId, value);
        return value;
      },
    },
    dealEvent: {
      findUnique: async ({where}: any) => db.events.get(where.id) ?? null,
      upsert: async ({where, create}: any) => {
        db.events.set(where.id, create);
        return create;
      },
      deleteMany: async ({where}: any) => {
        for (const [id, event] of db.events) {
          if (event.chainId === where.chainId && event.blockNumber >= where.blockNumber.gte) {
            db.events.delete(id);
          }
        }
        return {count: 1};
      },
    },
    deal: {upsert: vi.fn(async () => ({}))},
  },
  isDbConnected: () => true,
  connectDb: vi.fn(),
  disconnectDb: vi.fn(),
}));

const chainMock = vi.hoisted(() => ({
  provider: {
    getBlockNumber: vi.fn(),
    getBlock: vi.fn(),
  },
  logs: [] as any[],
  contract: {
    interface: {
      parseLog: vi.fn(() => ({name: "DealFunded", args: {dealId: `0x${"ab".repeat(32)}`}})),
    },
    queryFilter: vi.fn(),
    getDeal: vi.fn(),
  },
}));

vi.mock("../src/services/chain.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/services/chain.js")>();
  return {
    ...actual,
    providerFor: () => chainMock.provider,
    escrowFor: () => chainMock.contract,
    readTokenDecimals: async () => 2,
  };
});

import {DealIndexer} from "../src/services/indexer.js";
import type {ChainConfig} from "../src/config/chains.js";

const chain = {
  key: "polygon-amoy",
  chainId: 80002,
  name: "Polygon Amoy",
  nativeCurrency: "POL",
  rpcEnv: "POLYGON_AMOY_RPC_URL",
  defaultRpc: "http://localhost",
  explorer: "https://amoy.polygonscan.com",
  rpcUrl: "http://localhost",
  tokenAddress: "0x06289D9c452369abcb9bc1b5D6Adf80982C5679C",
  tokenSymbol: "mDDSC",
  tokenDecimals: 2,
  escrowAddress: "0x5FCeCa6BF91E6b6db9c5F6602C1019132ac6e0aA",
  startBlock: 100,
  deployedAt: "",
} satisfies ChainConfig;

function rawDeal() {
  return {
    exporter: "0x1111111111111111111111111111111111111111",
    importer: "0x2222222222222222222222222222222222222222",
    arbiter: "0x3333333333333333333333333333333333333333",
    treasury: "0x4444444444444444444444444444444444444444",
    amount: 100000n,
    feeBps: 100,
    exportDeadline: 1800000000n,
    disputeWindow: 604800n,
    shippedAt: 0n,
    disputedAt: 0n,
    resolutionBps: 0n,
    importerSigned: false,
    exporterSigned: false,
    status: 1n,
    evidenceHash: `0x${"0".repeat(64)}`,
  };
}

function log(overrides: Partial<any> = {}) {
  return {
    blockNumber: 110,
    blockHash: "0xhash110",
    transactionHash: "0xtx1",
    index: 0,
    topics: [],
    data: "0x",
    ...overrides,
  };
}

beforeEach(() => {
  db.cursors.clear();
  db.events.clear();
  vi.clearAllMocks();
  chainMock.provider.getBlockNumber.mockResolvedValue(200);
  chainMock.provider.getBlock.mockImplementation(async (block: number) => ({hash: `0xhash${block}`}));
  chainMock.contract.queryFilter.mockResolvedValue([log()]);
  chainMock.contract.getDeal.mockResolvedValue(rawDeal());
});

describe("deal indexer", () => {
  it("indexes confirmed events and persists the cursor with its block hash", async () => {
    const indexer = new DealIndexer(chain, {confirmations: 5, pollMs: 60_000});
    const result = await indexer.sync();
    expect(result).toEqual({from: 100, to: 195, events: 1});
    expect(db.cursors.get(80002)).toMatchObject({lastBlock: 195, lastBlockHash: "0xhash195"});
    expect(db.events.size).toBe(1);
    // Fake timers are not used, so make sure no polling timer is left behind.
    indexer.stop();
  });

  it("does nothing while the chain head is behind the confirmation lag", async () => {
    chainMock.provider.getBlockNumber.mockResolvedValue(102);
    const indexer = new DealIndexer(chain, {confirmations: 5, pollMs: 60_000});
    expect(await indexer.sync()).toBeNull();
    indexer.stop();
  });

  it("resumes from the stored cursor instead of rescanning", async () => {
    db.cursors.set(80002, {chainId: 80002, lastBlock: 150, lastBlockHash: "0xhash150"});
    const indexer = new DealIndexer(chain, {confirmations: 5, pollMs: 60_000});
    await indexer.sync();
    expect(chainMock.contract.queryFilter).toHaveBeenCalledWith("*", 151, 195);
    indexer.stop();
  });

  it("rewinds and drops orphaned events when the stored block hash no longer matches", async () => {
    db.cursors.set(80002, {chainId: 80002, lastBlock: 150, lastBlockHash: "0xoldhash"});
    db.events.set("old", {chainId: 80002, blockNumber: 150});
    chainMock.contract.queryFilter.mockResolvedValue([log({blockNumber: 151, blockHash: "0xhash151"})]);

    const indexer = new DealIndexer(chain, {confirmations: 5, pollMs: 60_000});
    await indexer.sync();

    expect(db.events.has("old")).toBe(false);
    expect(chainMock.contract.queryFilter).toHaveBeenCalledWith("*", 149, 195);
    indexer.stop();
  });

  it("ignores logs that are not TradeEscrow events", async () => {
    chainMock.contract.interface.parseLog.mockImplementationOnce(() => {
      throw new Error("not ours");
    });
    const indexer = new DealIndexer(chain, {confirmations: 5, pollMs: 60_000});
    const result = await indexer.sync();
    expect(result?.events).toBe(0);
    expect(db.events.size).toBe(0);
    indexer.stop();
  });
});
