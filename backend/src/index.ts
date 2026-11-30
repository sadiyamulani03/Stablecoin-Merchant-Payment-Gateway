import dotenv from "dotenv";
dotenv.config({path: process.env.ENV_FILE || "../.env"});
dotenv.config();
import Fastify from "fastify";
import cors from "@fastify/cors";
import cookie from "@fastify/cookie";
import helmet from "@fastify/helmet";
import rateLimit from "@fastify/rate-limit";
import jwt from "@fastify/jwt";
import {pathToFileURL} from "node:url";
import {registerAuth, SESSION_COOKIE} from "./plugins/auth.js";
import {registerRoutes} from "./routes/api.js";
import {connectDb, disconnectDb, isDbConnected} from "./lib/prisma.js";
import {CHAINS, defaultChain} from "./config/chains.js";
import {DealIndexer} from "./services/indexer.js";
import {env} from "./config/env.js";

type OriginPolicy = {exact: Set<string>; suffixes: string[]};

function buildOriginPolicy(raw: string): OriginPolicy {
  const exact = new Set<string>();
  const suffixes: string[] = [];
  for (const entry of raw.split(",")) {
    const value = entry.trim().replace(/^https?:\/\//i, "").replace(/\/+$/, "");
    if (!value || value === "*") continue;
    if (value.startsWith("*.")) {
      suffixes.push(value.slice(1).toLowerCase());
      continue;
    }
    exact.add(value.toLowerCase());
  }
  return {exact, suffixes};
}

function isOriginAllowed(origin: string, policy: OriginPolicy) {
  const value = origin.replace(/\/+$/, "").replace(/^https?:\/\//i, "").toLowerCase();
  if (policy.exact.has(value)) return true;
  return policy.suffixes.some((suffix) => value.endsWith(suffix) && value.length > suffix.length);
}

export async function buildServer() {
  const app = Fastify({
    logger: {
      level: env.LOG_LEVEL,
      redact: {
        paths: ["req.headers.authorization", "req.headers.cookie", 'req.headers["x-webhook-signature"]'],
        remove: true,
      },
    },
    bodyLimit: 256 * 1024,
    trustProxy: true,
  });

  const originPolicy = buildOriginPolicy(env.CORS_ORIGIN);
  await app.register(helmet, {contentSecurityPolicy: false});
  await app.register(cookie);
  await app.register(rateLimit, {max: 120, timeWindow: "1 minute"});
  await app.register(cors, {
    origin: (origin, cb) => {
      if (!origin) return cb(null, true);
      cb(null, isOriginAllowed(origin, originPolicy));
    },
    credentials: true,
    methods: ["GET", "POST", "OPTIONS"],
    allowedHeaders: ["Content-Type", "x-webhook-signature"],
    maxAge: 86400,
  });
  app.log.info(
    "CORS allowed origins: %s",
    [...originPolicy.exact, ...originPolicy.suffixes.map((s) => "*" + s)].join(", ") || "(none)",
  );

  const jwtSecret = env.JWT_SECRET || "development-only-change-this-secret-before-deploying";
  await app.register(jwt, {secret: jwtSecret, cookie: {cookieName: SESSION_COOKIE, signed: false}});
  await registerAuth(app);

  const primary = defaultChain();
  app.get("/health", async () => ({
    status: "ok",
    service: "stablecoin-gateway-api",
    database: isDbConnected() ? "connected" : "disconnected",
    chains: Object.values(CHAINS).map((chain) => ({
      key: chain.key,
      chainId: chain.chainId,
      configured: Boolean(chain.escrowAddress),
    })),
  }));

  app.get("/ready", async (_request, reply) => {
    const checks = {
      database: isDbConnected(),
      defaultChainConfigured: Boolean(primary.escrowAddress && primary.tokenAddress),
    };
    const ready = Object.values(checks).every(Boolean);
    return reply.code(ready ? 200 : 503).send({ready, checks});
  });

  await registerRoutes(app);
  return app;
}

async function connectDatabase(app: Fastify.FastifyInstance) {
  if (!env.DATABASE_URL) {
    app.log.warn("DATABASE_URL is not configured; database-dependent routes will return 503");
    return;
  }
  try {
    await connectDb();
    if (isDbConnected()) app.log.info("MySQL connected");
  } catch (err) {
    app.log.error("MySQL connection failed: %s", err instanceof Error ? err.message : String(err));
  }
}

const start = async () => {
  const app = await buildServer();
  await connectDatabase(app);

  let indexer: DealIndexer | null = null;
  if (env.INDEXER_ENABLED && isDbConnected()) {
    const chain = defaultChain();
    if (chain.escrowAddress) {
      indexer = new DealIndexer(chain, {
        confirmations: env.INDEXER_CONFIRMATIONS,
        pollMs: env.INDEXER_POLL_MS,
        logger: app.log,
      });
      await indexer.start();
      app.log.info("Indexer started for chain %d from block %d", chain.chainId, chain.startBlock);
    } else {
      app.log.warn("Indexer disabled: default chain has no escrow deployment");
    }
  }

  const shutdown = async (signal: string) => {
    app.log.info("Received %s, shutting down", signal);
    indexer?.stop();
    try {
      await app.close();
    } catch (err) {
      app.log.error("Error while closing the HTTP server: %s", err instanceof Error ? err.message : String(err));
    }
    try {
      await disconnectDb();
    } catch (err) {
      app.log.error("Error while closing MySQL: %s", err instanceof Error ? err.message : String(err));
    }
    process.exit(0);
  };
  process.once("SIGTERM", () => void shutdown("SIGTERM"));
  process.once("SIGINT", () => void shutdown("SIGINT"));

  await app.listen({port: env.PORT, host: env.HOST});
};
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  start().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
