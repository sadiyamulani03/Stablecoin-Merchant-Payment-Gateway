import type {FastifyInstance} from "fastify";
import {z} from "zod";
import crypto from "node:crypto";
import {formatUnits} from "ethers";
import {prisma, isDbConnected} from "../lib/prisma.js";
import {CHAINS, defaultChain, getChain} from "../config/chains.js";
import {getOnchainDeal} from "../services/chain.js";
import {issueNonce, verifySiwe, defaultDomain} from "../services/siwe.js";
import {SESSION_COOKIE} from "../plugins/auth.js";

const DEAL_ID = /^0x[0-9a-fA-F]{64}$/;
const ADDRESS = /^0x[0-9a-fA-F]{40}$/;

function requireDb(_req: unknown, reply: any, done: () => void) {
  if (!isDbConnected()) {
    reply.code(503).send({error: "Database unavailable", code: "DB_UNAVAILABLE"});
    return;
  }
  done();
}

const eventSchema = z.object({
  eventId: z.string().min(8).max(128),
  event: z.enum([
    "DealOpened",
    "DealFunded",
    "DealShipped",
    "DealApproved",
    "DealDisputed",
    "ResolutionSigned",
    "DealSettled",
    "DealCancelled",
  ]),
  dealId: z.string().regex(DEAL_ID),
  chain: z.string().refine((value) => Object.keys(CHAINS).includes(value), "Unsupported chain"),
});

const onboardSchema = z.object({
  name: z.string().min(2).max(120).optional(),
  tradeLicense: z.string().min(2).max(80).optional(),
  emirate: z.string().min(2).max(80).optional(),
  category: z.string().min(2).max(80).optional(),
  settlementPreference: z.enum(["stablecoin", "partner-fiat"]).default("stablecoin"),
});

function dealView(deal: {
  dealId: string;
  exporter: string;
  importer: string;
  arbiter: string;
  treasury: string;
  amountRaw: string;
  feeBps: number;
  exportDeadline: number;
  disputeWindow: number;
  shippedAt: number;
  disputedAt: number;
  resolutionBps: number;
  status: number;
  statusName: string;
  evidenceHash: string;
}, decimals: number) {
  return {
    dealId: deal.dealId,
    exporter: deal.exporter,
    importer: deal.importer,
    arbiter: deal.arbiter,
    treasury: deal.treasury,
    amountRaw: deal.amountRaw,
    amount: formatUnits(BigInt(deal.amountRaw), decimals),
    feeBps: deal.feeBps,
    exportDeadline: deal.exportDeadline,
    disputeWindow: deal.disputeWindow,
    shippedAt: deal.shippedAt,
    disputedAt: deal.disputedAt,
    resolutionBps: deal.resolutionBps,
    status: deal.status,
    statusName: deal.statusName,
    evidenceHash: deal.evidenceHash,
  };
}

export async function registerRoutes(app: FastifyInstance) {
  const chain = defaultChain();

  app.get("/api/chains", async () => ({
    default: chain.key,
    chains: Object.values(CHAINS).map((entry) => ({
      key: entry.key,
      name: entry.name,
      chainId: entry.chainId,
      explorer: entry.explorer,
      tokenAddress: entry.tokenAddress,
      tokenSymbol: entry.tokenSymbol,
      escrowAddress: entry.escrowAddress,
      configured: Boolean(entry.escrowAddress && entry.tokenAddress),
    })),
  }));

  // ------------------------------------------------------------------
  // Sign-In With Ethereum
  // ------------------------------------------------------------------

  app.post(
    "/api/auth/nonce",
    {preHandler: requireDb, config: {rateLimit: {max: 20, timeWindow: "1 minute"}}},
    async (request, reply) => {
      const body = z.object({address: z.string().regex(ADDRESS)}).safeParse(request.body);
      if (!body.success) return reply.code(400).send({error: "A valid wallet address is required"});
      try {
        const nonce = await issueNonce(body.data.address);
        return {
          nonce: nonce.nonce,
          expiresAt: nonce.expiresAt.toISOString(),
          domain: defaultDomain(),
          chainId: chain.chainId,
        };
      } catch (error) {
        request.log.error("issueNonce failed: %s", error instanceof Error ? error.message : String(error));
        return reply.code(400).send({error: "Could not issue a sign-in nonce"});
      }
    },
  );

  app.post(
    "/api/auth/verify",
    {preHandler: requireDb, config: {rateLimit: {max: 10, timeWindow: "1 minute"}}},
    async (request, reply) => {
      const body = z
        .object({message: z.string().min(40).max(4_000), signature: z.string().regex(/^0x[0-9a-fA-F]{130}$/)})
        .safeParse(request.body);
      if (!body.success) return reply.code(400).send({error: "Invalid sign-in payload"});

      try {
        const {address} = await verifySiwe({
          message: body.data.message,
          signature: body.data.signature,
          expectedDomain: defaultDomain(),
        });
        const wallet = address.toLowerCase();
        const merchant = await prisma.merchant.upsert({
          where: {walletAddress: wallet},
          create: {walletAddress: wallet, status: "testnet_active"},
          update: {},
        });
        const token = app.jwt.sign({wallet, merchantId: merchant.id}, {expiresIn: "12h"});
        reply.setCookie(SESSION_COOKIE, token, {
          httpOnly: true,
          secure: process.env.NODE_ENV === "production",
          // The app and API are separate sites (vercel.app vs onrender.com) in production, so a
          // Lax cookie would be dropped on the credentialed XHR that follows sign-in.
          sameSite: process.env.NODE_ENV === "production" ? "none" : "lax",
          path: "/",
          maxAge: 12 * 60 * 60,
        });
        return {walletAddress: address, merchantId: merchant.id};
      } catch (error) {
        const message = error instanceof Error ? error.message : "Sign-in failed";
        request.log.warn("SIWE verification failed: %s", message);
        return reply.code(401).send({error: message, code: "SIWE_INVALID"});
      }
    },
  );

  app.post("/api/auth/logout", async (_request, reply) => {
    reply.clearCookie(SESSION_COOKIE, {path: "/"});
    return {ok: true};
  });

  app.get("/api/auth/me", {preHandler: [app.authenticate, requireDb]}, async (request) => {
    const merchant = await prisma.merchant.findUnique({where: {walletAddress: request.user.wallet}});
    return {walletAddress: request.user.wallet, merchant: merchant ?? null};
  });

  // ------------------------------------------------------------------
  // Merchant profile (authenticated, own wallet only)
  // ------------------------------------------------------------------

  app.post("/api/merchants/onboard", {preHandler: [app.authenticate, requireDb]}, async (request, reply) => {
    const parsed = onboardSchema.safeParse(request.body ?? {});
    if (!parsed.success) {
      return reply.code(400).send({error: "Invalid onboarding details", details: parsed.error.flatten()});
    }
    const merchant = await prisma.merchant.upsert({
      where: {walletAddress: request.user.wallet},
      create: {
        walletAddress: request.user.wallet,
        status: "testnet_active",
        settlementPreference: parsed.data.settlementPreference,
        name: parsed.data.name,
        tradeLicense: parsed.data.tradeLicense,
        emirate: parsed.data.emirate,
        category: parsed.data.category,
      },
      update: {
        settlementPreference: parsed.data.settlementPreference,
        name: parsed.data.name,
        tradeLicense: parsed.data.tradeLicense,
        emirate: parsed.data.emirate,
        category: parsed.data.category,
      },
    });
    return reply.code(201).send({merchant});
  });

  // ------------------------------------------------------------------
  // Deals
  // ------------------------------------------------------------------

  app.get("/api/deals", {preHandler: requireDb}, async (request, reply) => {
    const parsed = z
      .object({
        wallet: z.string().regex(ADDRESS),
        role: z.enum(["exporter", "importer", "arbiter", "all"]).default("all"),
        chainId: z.coerce.number().int().optional(),
        status: z.coerce.number().int().min(0).max(5).optional(),
        limit: z.coerce.number().int().min(1).max(100).default(50),
      })
      .safeParse(request.query);
    if (!parsed.success) {
      return reply.code(400).send({error: "wallet is required; role must be exporter, importer, arbiter or all"});
    }
    const wallet = parsed.data.wallet.toLowerCase();
    const chainId = parsed.data.chainId ?? chain.chainId;
    const roleWhere =
      parsed.data.role === "all"
        ? {OR: [{exporter: wallet}, {importer: wallet}, {arbiter: wallet}]}
        : {[parsed.data.role]: wallet};

    const deals = await prisma.deal.findMany({
      where: {
        chainId,
        ...roleWhere,
        ...(parsed.data.status === undefined ? {} : {status: parsed.data.status}),
      },
      orderBy: {updatedAt: "desc"},
      take: parsed.data.limit,
    });
    return {
      chainId,
      decimals: chain.tokenDecimals,
      deals: deals.map((deal) => dealView(deal, chain.tokenDecimals)),
    };
  });

  app.get("/api/deals/:dealId", async (request, reply) => {
    const params = z.object({dealId: z.string().regex(DEAL_ID)}).safeParse(request.params);
    if (!params.success) {
      return reply.code(400).send({error: "dealId must be a 32-byte hex string", code: "INVALID_DEAL_ID"});
    }
    const dealId = params.data.dealId;
    const chainParam = z.object({chainId: z.coerce.number().int().optional()}).safeParse(request.query);
    const target = chainParam.success && chainParam.data.chainId
      ? getChain(chainParam.data.chainId)
      : chain;

    let onchain = null;
    let chainError = "";
    try {
      onchain = await getOnchainDeal(target, dealId);
    } catch (error) {
      chainError = error instanceof Error ? error.message : String(error);
      request.log.error("getOnchainDeal failed: %s", chainError);
    }

    let timeline: unknown[] = [];
    if (isDbConnected()) {
      timeline = await prisma.dealEvent.findMany({
        where: {chainId: target.chainId, dealId},
        orderBy: [{blockNumber: "asc"}, {logIndex: "asc"}],
        take: 200,
      });
    }

    if (onchain) {
      return {
        source: "chain",
        chainId: target.chainId,
        explorer: target.explorer,
        token: {address: target.tokenAddress, symbol: target.tokenSymbol, decimals: onchain.tokenDecimals},
        deal: onchain,
        timeline,
      };
    }

    if (chainError) {
      const indexed = isDbConnected() ? await prisma.deal.findUnique({where: {dealId}}) : null;
      if (indexed) {
        return {
          source: "index",
          stale: true,
          warning: "Chain RPC unavailable; showing the last indexed state.",
          chainId: target.chainId,
          explorer: target.explorer,
          token: {address: target.tokenAddress, symbol: target.tokenSymbol, decimals: target.tokenDecimals},
          deal: dealView(indexed, target.tokenDecimals),
          timeline,
        };
      }
      return reply
        .code(502)
        .send({error: "Chain RPC unavailable; deal status is unknown.", code: "CHAIN_UNAVAILABLE"});
    }

    return reply.code(404).send({error: "Deal not found on chain.", code: "DEAL_NOT_FOUND"});
  });

  app.get("/api/stats", {preHandler: requireDb}, async (request, reply) => {
    const parsed = z
      .object({chainId: z.coerce.number().int().optional()})
      .safeParse(request.query);
    if (!parsed.success) return reply.code(400).send({error: "Invalid chainId"});
    const chainId = parsed.data.chainId ?? chain.chainId;

    const deals = await prisma.deal.findMany({
      where: {chainId},
      select: {status: true, statusName: true, amountRaw: true},
    });
    const byStatus: Record<string, number> = {};
    let settledRaw = BigInt(0);
    let lockedRaw = BigInt(0);
    for (const deal of deals) {
      byStatus[deal.statusName] = (byStatus[deal.statusName] ?? 0) + 1;
      const amount = BigInt(deal.amountRaw);
      if (deal.status === 4) settledRaw += amount;
      if (deal.status >= 1 && deal.status <= 3) lockedRaw += amount;
    }
    return {
      chainId,
      decimals: chain.tokenDecimals,
      totalDeals: deals.length,
      byStatus,
      settledVolume: formatUnits(settledRaw, chain.tokenDecimals),
      lockedVolume: formatUnits(lockedRaw, chain.tokenDecimals),
    };
  });

  // ------------------------------------------------------------------
  // Webhooks (HMAC + replay protection)
  // ------------------------------------------------------------------

  app.post("/api/webhooks/chain", {preHandler: requireDb}, async (request, reply) => {
    const secret = process.env.WEBHOOK_SECRET;
    if (!secret) return reply.code(503).send({error: "Webhook secret not configured"});

    const supplied = request.headers["x-webhook-signature"];
    const raw = JSON.stringify(request.body);
    const expected = crypto.createHmac("sha256", secret).update(raw).digest("hex");

    if (
      typeof supplied !== "string" ||
      supplied.length !== expected.length ||
      !crypto.timingSafeEqual(Buffer.from(supplied), Buffer.from(expected))
    ) {
      return reply.code(401).send({error: "Invalid webhook signature"});
    }

    const body = eventSchema.safeParse(request.body);
    if (!body.success) return reply.code(400).send({error: "Invalid webhook payload"});

    try {
      await prisma.webhookEvent.create({
        data: {
          eventId: body.data.eventId,
          payloadHash: crypto.createHash("sha256").update(raw).digest("hex"),
        },
      });
    } catch (error) {
      if ((error as {code?: string}).code === "P2002") {
        return {accepted: true, duplicate: true, eventId: body.data.eventId};
      }
      throw error;
    }

    return {accepted: true, eventId: body.data.eventId};
  });
}
