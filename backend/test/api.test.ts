import {describe, it, expect, vi, beforeEach, beforeAll} from "vitest";
import Fastify, {type FastifyInstance} from "fastify";
import crypto from "node:crypto";

const mocks = vi.hoisted(() => ({
  deal: {findMany: vi.fn(), findUnique: vi.fn()},
  dealEvent: {findMany: vi.fn()},
  webhookEvent: {create: vi.fn()},
  merchant: {upsert: vi.fn(), findUnique: vi.fn()},
  getOnchainDeal: vi.fn(),
}));

vi.mock("../src/lib/prisma.js", () => ({
  prisma: {
    deal: mocks.deal,
    dealEvent: mocks.dealEvent,
    webhookEvent: mocks.webhookEvent,
    merchant: mocks.merchant,
    siweNonce: {create: vi.fn(), updateMany: vi.fn()},
  },
  isDbConnected: () => true,
  connectDb: vi.fn(),
  disconnectDb: vi.fn(),
}));

vi.mock("../src/services/chain.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/services/chain.js")>();
  return {...actual, getOnchainDeal: mocks.getOnchainDeal};
});

import {registerRoutes} from "../src/routes/api.js";

const DEAL_ID = `0x${"ab".repeat(32)}`;
const WALLET = "0x81A4d25Ae3f981A67ab6098AA8Ea2b7B821d734E";
const SECRET = "a-test-webhook-secret-value";

let app: FastifyInstance;

beforeAll(async () => {
  process.env.WEBHOOK_SECRET = SECRET;
  app = Fastify({logger: false});
  app.decorate("authenticate", async (request: any, reply: any) => {
    if (!request.headers["x-test-auth"]) return reply.code(401).send({error: "Unauthorized"});
    request.user = {wallet: WALLET.toLowerCase(), merchantId: "m-1"};
  });
  app.decorate("optionalAuth", async () => {});
  await registerRoutes(app);
  await app.ready();
});

beforeEach(() => {
  vi.clearAllMocks();
  mocks.deal.findMany.mockResolvedValue([]);
  mocks.dealEvent.findMany.mockResolvedValue([]);
});

const indexedDeal = {
  dealId: DEAL_ID,
  chainId: 80002,
  exporter: WALLET.toLowerCase(),
  importer: "0x1111111111111111111111111111111111111111",
  arbiter: "0x2222222222222222222222222222222222222222",
  treasury: "0x3333333333333333333333333333333333333333",
  amountRaw: "100000",
  feeBps: 100,
  exportDeadline: 1_800_000_000,
  disputeWindow: 604800,
  shippedAt: 0,
  disputedAt: 0,
  resolutionBps: 0,
  status: 1,
  statusName: "Funded",
  evidenceHash: "0x" + "0".repeat(64),
};

describe("deals API", () => {
  it("requires a wallet for the list endpoint", async () => {
    const res = await app.inject({method: "GET", url: "/api/deals"});
    expect(res.statusCode).toBe(400);
  });

  it("filters by role", async () => {
    mocks.deal.findMany.mockResolvedValue([indexedDeal]);
    const res = await app.inject({method: "GET", url: `/api/deals?wallet=${WALLET}&role=exporter`});
    expect(res.statusCode).toBe(200);
    const call = mocks.deal.findMany.mock.calls[0][0];
    expect(call.where.exporter).toBe(WALLET.toLowerCase());
    const body = res.json();
    expect(body.deals[0].amount).toBe("1000.0");
  });

  it("returns 404 for an unknown deal", async () => {
    mocks.getOnchainDeal.mockResolvedValue(null);
    const res = await app.inject({method: "GET", url: `/api/deals/${DEAL_ID}`});
    expect(res.statusCode).toBe(404);
    expect(res.json().code).toBe("DEAL_NOT_FOUND");
  });

  it("serves the indexed state, flagged stale, when the RPC fails", async () => {
    mocks.getOnchainDeal.mockRejectedValue(new Error("rpc down"));
    mocks.deal.findUnique.mockResolvedValue(indexedDeal);
    const res = await app.inject({method: "GET", url: `/api/deals/${DEAL_ID}`});
    expect(res.statusCode).toBe(200);
    expect(res.json().source).toBe("index");
    expect(res.json().stale).toBe(true);
  });

  it("returns 502 when neither chain nor index has the deal", async () => {
    mocks.getOnchainDeal.mockRejectedValue(new Error("rpc down"));
    mocks.deal.findUnique.mockResolvedValue(null);
    const res = await app.inject({method: "GET", url: `/api/deals/${DEAL_ID}`});
    expect(res.statusCode).toBe(502);
    expect(res.json().code).toBe("CHAIN_UNAVAILABLE");
  });

  it("rejects a malformed deal id without hitting the chain", async () => {
    const res = await app.inject({method: "GET", url: "/api/deals/0xdead"});
    expect(res.statusCode).toBe(400);
    expect(mocks.getOnchainDeal).not.toHaveBeenCalled();
  });

  it("serves on-chain truth with the indexed timeline", async () => {
    mocks.getOnchainDeal.mockResolvedValue({
      dealId: DEAL_ID,
      exporter: WALLET,
      importer: indexedDeal.importer,
      arbiter: indexedDeal.arbiter,
      treasury: indexedDeal.treasury,
      amountRaw: "100000",
      amount: "1000.0",
      feeBps: 100,
      exportDeadline: 1_800_000_000,
      disputeWindow: 604800,
      shippedAt: 0,
      disputedAt: 0,
      resolutionBps: 0,
      importerSigned: false,
      exporterSigned: false,
      status: 1,
      statusName: "Funded",
      evidenceHash: "0x" + "0".repeat(64),
      tokenDecimals: 2,
    });
    mocks.dealEvent.findMany.mockResolvedValue([{id: "e1", name: "DealOpened"}]);
    const res = await app.inject({method: "GET", url: `/api/deals/${DEAL_ID}`});
    expect(res.statusCode).toBe(200);
    expect(res.json().source).toBe("chain");
    expect(res.json().timeline).toHaveLength(1);
  });
});

describe("stats API", () => {
  it("aggregates counts and volumes", async () => {
    mocks.deal.findMany.mockResolvedValue([
      {...indexedDeal, status: 4, statusName: "Settled"},
      {...indexedDeal, dealId: "0x" + "cd".repeat(32), status: 1, statusName: "Funded"},
    ]);
    const res = await app.inject({method: "GET", url: "/api/stats"});
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.totalDeals).toBe(2);
    expect(body.settledVolume).toBe("1000.0");
    expect(body.lockedVolume).toBe("1000.0");
    expect(body.byStatus.Settled).toBe(1);
  });
});

describe("webhook security", () => {
  const payload = {eventId: "evt-12345678", event: "DealFunded", dealId: DEAL_ID, chain: "polygon-amoy"};

  function signed(body: unknown) {
    const raw = JSON.stringify(body);
    return crypto.createHmac("sha256", SECRET).update(raw).digest("hex");
  }

  it("accepts a correctly signed event", async () => {
    mocks.webhookEvent.create.mockResolvedValue({});
    const res = await app.inject({
      method: "POST",
      url: "/api/webhooks/chain",
      headers: {"content-type": "application/json", "x-webhook-signature": signed(payload)},
      payload,
    });
    expect(res.statusCode).toBe(200);
  });

  it("rejects a bad signature", async () => {
    const res = await app.inject({
      method: "POST",
      url: "/api/webhooks/chain",
      headers: {"content-type": "application/json", "x-webhook-signature": "0".repeat(64)},
      payload,
    });
    expect(res.statusCode).toBe(401);
  });

  it("treats a duplicate event id as idempotent", async () => {
    mocks.webhookEvent.create.mockRejectedValue({code: "P2002"});
    const res = await app.inject({
      method: "POST",
      url: "/api/webhooks/chain",
      headers: {"content-type": "application/json", "x-webhook-signature": signed(payload)},
      payload,
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().duplicate).toBe(true);
  });

  it("rejects an unsupported chain", async () => {
    const bad = {...payload, chain: "ethereum-mainnet"};
    const res = await app.inject({
      method: "POST",
      url: "/api/webhooks/chain",
      headers: {"content-type": "application/json", "x-webhook-signature": signed(bad)},
      payload: bad,
    });
    expect(res.statusCode).toBe(400);
  });
});

describe("auth gates", () => {
  it("rejects an unauthenticated profile read", async () => {
    const res = await app.inject({method: "GET", url: "/api/auth/me"});
    expect(res.statusCode).toBe(401);
  });

  it("returns the session wallet when authenticated", async () => {
    mocks.merchant.findUnique.mockResolvedValue({id: "m-1", walletAddress: WALLET.toLowerCase()});
    const res = await app.inject({method: "GET", url: "/api/auth/me", headers: {"x-test-auth": "1"}});
    expect(res.statusCode).toBe(200);
    expect(res.json().walletAddress).toBe(WALLET.toLowerCase());
  });
});
