import { z } from "zod";

/**
 * All settings come from environment variables (see .env.example).
 * In development, missing secrets fall back to fixed dev values with a warning.
 * In production, every secret is required.
 */
const DEV_SECRET = "dev-only-secret-change-me-dev-only-secret-change-me";
const DEV_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString("base64");

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().default(4000),
  /** Postgres connection string. When empty, an embedded Postgres (PGlite) is used — development only. */
  DATABASE_URL: z.string().optional(),
  PGLITE_DIR: z.string().default(".data/pglite"),

  JWT_ACCESS_SECRET: z.string().min(32).optional(),
  OTP_PEPPER: z.string().min(32).optional(),
  /** 32 random bytes, base64. Encrypts TOTP secrets (and, later, IBANs and gate codes). */
  DATA_ENCRYPTION_KEY: z.string().optional(),

  /** Comma-separated list of browser origins allowed to call the API. */
  CORS_ORIGINS: z.string().default("http://localhost:5173"),

  SMS_PROVIDER: z.enum(["console", "quo"]).default("console"),
  QUO_API_KEY: z.string().optional(),
  /** Your Quo number: either its id (PN…) or the number in E.164 (+1…). */
  QUO_FROM: z.string().optional(),
  QUO_BASE_URL: z.string().url().default("https://api.quo.com"),

  OTP_TTL_SECONDS: z.coerce.number().int().positive().default(300),
  OTP_RESEND_SECONDS: z.coerce.number().int().positive().default(60),
  OTP_MAX_PER_HOUR: z.coerce.number().int().positive().default(5),
  OTP_MAX_ATTEMPTS: z.coerce.number().int().positive().default(5),
  ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().positive().default(900),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().positive().default(30),
  ADMIN_REFRESH_TOKEN_TTL_HOURS: z.coerce.number().int().positive().default(12),
});

export type Env = z.infer<typeof envSchema>;

export interface Config {
  env: Env["NODE_ENV"];
  isProd: boolean;
  port: number;
  databaseUrl?: string;
  pgliteDir: string;
  jwtAccessSecret: string;
  otpPepper: string;
  dataEncryptionKey: Buffer;
  corsOrigins: string[];
  sms: { provider: "console" | "quo"; quoApiKey?: string; quoFrom?: string; quoBaseUrl: string };
  otp: { ttlSeconds: number; resendSeconds: number; maxPerHour: number; maxAttempts: number };
  tokens: { accessTtlSeconds: number; refreshTtlDays: number; adminRefreshTtlHours: number };
}

export function loadConfig(source: NodeJS.ProcessEnv = process.env): Config {
  // `KEY=` with nothing after it (as in .env.example) means "not set".
  const cleaned = Object.fromEntries(Object.entries(source).filter(([, v]) => v !== undefined && v.trim() !== ""));
  const parsed = envSchema.safeParse(cleaned);
  if (!parsed.success) {
    throw new Error(`Invalid environment:\n${parsed.error.issues.map((i) => `  ${i.path.join(".")}: ${i.message}`).join("\n")}`);
  }
  const e = parsed.data;
  const isProd = e.NODE_ENV === "production";
  const missing: string[] = [];

  const secret = (name: "JWT_ACCESS_SECRET" | "OTP_PEPPER") => {
    const value = e[name];
    if (value) return value;
    if (isProd) missing.push(name);
    return DEV_SECRET;
  };

  const jwtAccessSecret = secret("JWT_ACCESS_SECRET");
  const otpPepper = secret("OTP_PEPPER");

  let dataEncryptionKey: Buffer;
  if (e.DATA_ENCRYPTION_KEY) {
    dataEncryptionKey = Buffer.from(e.DATA_ENCRYPTION_KEY, "base64");
    if (dataEncryptionKey.length !== 32) throw new Error("DATA_ENCRYPTION_KEY must be 32 bytes, base64-encoded");
  } else {
    if (isProd) missing.push("DATA_ENCRYPTION_KEY");
    dataEncryptionKey = Buffer.from(DEV_ENCRYPTION_KEY, "base64");
  }

  if (isProd && !e.DATABASE_URL) missing.push("DATABASE_URL");
  if (e.SMS_PROVIDER === "quo") {
    if (!e.QUO_API_KEY) missing.push("QUO_API_KEY");
    if (!e.QUO_FROM) missing.push("QUO_FROM");
  }
  if (isProd && e.SMS_PROVIDER === "console") missing.push("SMS_PROVIDER=quo (console is for development only)");
  if (missing.length) throw new Error(`Missing required settings: ${missing.join(", ")}`);

  return {
    env: e.NODE_ENV,
    isProd,
    port: e.PORT,
    databaseUrl: e.DATABASE_URL || undefined,
    pgliteDir: e.PGLITE_DIR,
    jwtAccessSecret,
    otpPepper,
    dataEncryptionKey,
    corsOrigins: e.CORS_ORIGINS.split(",").map((s) => s.trim()).filter(Boolean),
    sms: { provider: e.SMS_PROVIDER, quoApiKey: e.QUO_API_KEY, quoFrom: e.QUO_FROM, quoBaseUrl: e.QUO_BASE_URL },
    otp: { ttlSeconds: e.OTP_TTL_SECONDS, resendSeconds: e.OTP_RESEND_SECONDS, maxPerHour: e.OTP_MAX_PER_HOUR, maxAttempts: e.OTP_MAX_ATTEMPTS },
    tokens: { accessTtlSeconds: e.ACCESS_TOKEN_TTL_SECONDS, refreshTtlDays: e.REFRESH_TOKEN_TTL_DAYS, adminRefreshTtlHours: e.ADMIN_REFRESH_TOKEN_TTL_HOURS },
  };
}
