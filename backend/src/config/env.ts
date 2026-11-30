import {z} from "zod";

const isProduction = process.env.NODE_ENV === "production";

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  HOST: z.string().default("0.0.0.0"),
  LOG_LEVEL: z.string().default("info"),
  DATABASE_URL: z.string().min(1).optional(),
  JWT_SECRET: z.string().min(32).optional(),
  CORS_ORIGIN: z.string().default("http://localhost:3000"),
  AUTH_DOMAIN: z.string().default("localhost:3000"),
  DEFAULT_CHAIN_ID: z.coerce.number().int().optional(),
  WEBHOOK_SECRET: z.string().min(16).optional(),
  INDEXER_CONFIRMATIONS: z.coerce.number().int().min(1).max(100).default(5),
  INDEXER_POLL_MS: z.coerce.number().int().min(1_000).max(600_000).default(15_000),
  INDEXER_ENABLED: z
    .string()
    .optional()
    .transform((value) => value !== "false"),
});

export type Env = z.infer<typeof schema>;

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const parsed = schema.safeParse(source);
  if (!parsed.success) {
    const lines = parsed.error.issues.map((issue) => `  ${issue.path.join(".")}: ${issue.message}`);
    throw new Error(`Invalid environment configuration:\n${lines.join("\n")}`);
  }
  const env = parsed.data;

  if (isProduction) {
    if (!env.JWT_SECRET) throw new Error("JWT_SECRET must be set in production");
    if (env.JWT_SECRET === "development-only-change-this-secret-before-deploying") {
      throw new Error("JWT_SECRET is still the development default");
    }
    if (!env.DATABASE_URL) throw new Error("DATABASE_URL must be set in production");
    if (!env.WEBHOOK_SECRET) throw new Error("WEBHOOK_SECRET must be set in production");
    if (!env.JWT_SECRET || env.JWT_SECRET.length < 32) {
      throw new Error("JWT_SECRET must be at least 32 characters");
    }
  }

  return env;
}

export const env = loadEnv();
