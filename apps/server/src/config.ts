import { networkInterfaces } from "node:os";
import { z } from "zod";

/** This computer's Wi-Fi/LAN address, so phones on the same network can open links. */
function lanAddress(): string | null {
  for (const list of Object.values(networkInterfaces())) {
    for (const a of list ?? []) if (a.family === "IPv4" && !a.internal && !a.address.startsWith("169.254.")) return a.address;
  }
  return null;
}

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
  /** 32 random bytes, base64. Encrypts TOTP secrets (and bank numbers; later, gate codes). */
  DATA_ENCRYPTION_KEY: z.string().optional(),

  /** Comma-separated list of browser origins allowed to call the API. */
  CORS_ORIGINS: z.string().default("http://localhost:5173"),

  SMS_PROVIDER: z.enum(["console", "quo"]).default("console"),
  QUO_API_KEY: z.string().optional(),
  /** Your Quo number: either its id (PN…) or the number in E.164 (+1…). */
  QUO_FROM: z.string().optional(),
  QUO_BASE_URL: z.string().url().default("https://api.quo.com"),

  /** Where this API is reachable from phones and browsers (payment pages, file links). */
  PUBLIC_URL: z.string().url().optional(),
  /** Admin web address (links in emails, payment return pages). In production defaults to PUBLIC_URL, which serves the admin. */
  ADMIN_WEB_URL: z.string().url().optional(),
  /** Outgoing email (login details for new staff). Without SMTP_HOST nothing is emailed. */
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().int().positive().default(587),
  SMTP_USER: z.string().optional(),
  SMTP_PASSWORD: z.string().optional(),
  /** Sender, e.g. "Petals <office@example.com>". Defaults to SMTP_USER. */
  MAIL_FROM: z.string().optional(),
  /** Contact address printed on the privacy policy page. */
  PRIVACY_EMAIL: z.string().email().optional(),
  /** Customer web app address, used on affiliate invite pages. Without it they only offer the phone app. */
  CUSTOMER_WEB_URL: z.string().url().optional(),
  /** Built admin website to serve from this address (the deployment puts it here). */
  ADMIN_DIST_DIR: z.string().default("admin-web"),
  UPLOADS_DIR: z.string().default(".data/uploads"),

  /** Stripe. Without a secret key, a local test payment page is used instead. */
  STRIPE_SECRET_KEY: z.string().optional(),
  STRIPE_WEBHOOK_SECRET: z.string().optional(),
  /** Google Routes API key for traffic-aware arrival times. Without it, times are straight-line estimates. */
  GOOGLE_MAPS_SERVER_KEY: z.string().optional(),
  /** OAuth client for "Connect Google" in Settings (sends email via a connected Gmail account instead of SMTP). */
  GOOGLE_CLIENT_ID: z.string().optional(),
  GOOGLE_CLIENT_SECRET: z.string().optional(),
  /** Expo push. Leave empty in development to print pushes to the log. */
  PUSH_PROVIDER: z.enum(["console", "expo", "fcm"]).default("console"),
  /** Firebase service account key (JSON or base64 JSON) for Android push. Needed when PUSH_PROVIDER=fcm. */
  FCM_SERVICE_ACCOUNT: z.string().optional(),
  EXPO_ACCESS_TOKEN: z.string().optional(),
  /** Admin two-step verification. Can only be turned off outside production (demos). */
  ADMIN_REQUIRE_2FA: z.enum(["true", "false"]).default("true"),
  /** Run the background worker inside the API process (simplest setup). */
  RUN_WORKER: z.enum(["true", "false"]).default("true"),

  /**
   * Sign-in for app store reviewers, who can't receive a text: this number gets this code.
   * Off unless both are set. Only a 555-01XX number (reserved for fiction) is accepted,
   * so it can never open a real person's account.
   */
  REVIEW_PHONE: z.string().regex(/^\+1\d{3}55501\d{2}$/, "must be a +1…55501XX test number").optional(),
  REVIEW_CODE: z.string().regex(/^\d{6}$/, "must be 6 digits").optional(),
  /**
   * More fake numbers with fixed codes, for testing without a texting account — never a real
   * person's number. "+1…55501XX:NNNNNN,+1…55501YY:NNNNNN". Works for customer and partner sign-in.
   */
  TEST_PHONES: z.string().optional(),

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
  publicUrl: string;
  adminWebUrl: string;
  privacyEmail?: string;
  review?: { phone: string; code: string };
  testPhones: Map<string, string>;
  mail: { host?: string; port: number; user?: string; password?: string; from?: string };
  customerWebUrl?: string;
  adminDistDir: string;
  uploadsDir: string;
  stripe: { secretKey?: string; webhookSecret?: string };
  push: { provider: "console" | "expo" | "fcm"; expoAccessToken?: string; fcmServiceAccount?: string };
  runWorker: boolean;
  adminRequire2fa: boolean;
  googleMapsServerKey?: string;
  google?: { clientId: string; clientSecret: string };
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
  if (e.PUSH_PROVIDER === "fcm" && !e.FCM_SERVICE_ACCOUNT) missing.push("FCM_SERVICE_ACCOUNT");
  if (e.STRIPE_SECRET_KEY && !e.STRIPE_WEBHOOK_SECRET) missing.push("STRIPE_WEBHOOK_SECRET");
  if (isProd && !e.STRIPE_SECRET_KEY) missing.push("STRIPE_SECRET_KEY");
  if (isProd && !e.PUBLIC_URL) missing.push("PUBLIC_URL");
  if (isProd && e.SMS_PROVIDER === "console") missing.push("SMS_PROVIDER=quo (console is for development only)");
  if (isProd && e.ADMIN_REQUIRE_2FA === "false") throw new Error("ADMIN_REQUIRE_2FA=false is not allowed in production");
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
    // Development without PUBLIC_URL: use the LAN address so phones can open payment pages and photos.
    publicUrl: (e.PUBLIC_URL ?? (e.NODE_ENV === "development" && lanAddress() ? `http://${lanAddress()}:${e.PORT}` : `http://localhost:${e.PORT}`)).replace(/\/$/, ""),
    adminWebUrl: (e.ADMIN_WEB_URL ?? (isProd ? e.PUBLIC_URL! : "http://localhost:5173")).replace(/\/$/, ""),
    privacyEmail: e.PRIVACY_EMAIL,
    review: e.REVIEW_PHONE && e.REVIEW_CODE ? { phone: e.REVIEW_PHONE, code: e.REVIEW_CODE } : undefined,
    testPhones: parseTestPhones(e.TEST_PHONES, isProd),
    mail: { host: e.SMTP_HOST, port: e.SMTP_PORT, user: e.SMTP_USER, password: e.SMTP_PASSWORD, from: e.MAIL_FROM ?? e.SMTP_USER },
    customerWebUrl: e.CUSTOMER_WEB_URL?.replace(/\/$/, ""),
    adminDistDir: e.ADMIN_DIST_DIR,
    uploadsDir: e.UPLOADS_DIR,
    stripe: { secretKey: e.STRIPE_SECRET_KEY, webhookSecret: e.STRIPE_WEBHOOK_SECRET },
    push: { provider: e.PUSH_PROVIDER, expoAccessToken: e.EXPO_ACCESS_TOKEN, fcmServiceAccount: e.FCM_SERVICE_ACCOUNT },
    runWorker: e.RUN_WORKER === "true",
    adminRequire2fa: e.ADMIN_REQUIRE_2FA === "true",
    googleMapsServerKey: e.GOOGLE_MAPS_SERVER_KEY,
    google: e.GOOGLE_CLIENT_ID && e.GOOGLE_CLIENT_SECRET ? { clientId: e.GOOGLE_CLIENT_ID, clientSecret: e.GOOGLE_CLIENT_SECRET } : undefined,
  };
}

/** Only +1…55501XX (the block reserved for fiction) can ever get a free pass, even if entered wrong. */
function parseTestPhones(raw: string | undefined, isProd: boolean): Map<string, string> {
  const map = new Map<string, string>();
  if (!raw) return map;
  for (const pair of raw.split(",").map((s) => s.trim()).filter(Boolean)) {
    const [phone, code] = pair.split(":");
    if (!phone || !code || !/^\+1\d{3}55501\d{2}$/.test(phone) || !/^\d{6}$/.test(code)) {
      throw new Error(`TEST_PHONES: bad entry "${pair}" — use +1…55501XX:NNNNNN`);
    }
    map.set(phone, code);
  }
  if (map.size && isProd) throw new Error("TEST_PHONES is for testing only and must stay empty when NODE_ENV=production");
  return map;
}
