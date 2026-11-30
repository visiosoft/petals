import { pino } from "pino";
import { loadConfig, type Config } from "./config";
import type { AppContext } from "./context";
import { createDb, type DbHandle } from "./db/client";
import { createSmsProvider } from "./sms";

/** Builds the shared context used by the API entry point and the scripts. */
export async function bootstrap(overrides: Partial<Config> = {}): Promise<{ ctx: AppContext; handle: DbHandle }> {
  const config = { ...loadConfig(), ...overrides };
  const logger = pino({
    level: process.env.LOG_LEVEL ?? (config.isProd ? "info" : "debug"),
    redact: ["password", "code", "refreshToken", "accessToken"],
    ...(!config.isProd && { transport: { target: "pino-pretty", options: { colorize: true, translateTime: "HH:MM:ss" } } }),
  });

  if (!config.databaseUrl) logger.warn(`DATABASE_URL not set — using embedded Postgres (PGlite) in ${config.pgliteDir}. Development only.`);
  if (config.jwtAccessSecret.startsWith("dev-only")) logger.warn("Using development secrets. Set JWT_ACCESS_SECRET, OTP_PEPPER and DATA_ENCRYPTION_KEY before deploying.");
  if (config.sms.provider === "console") logger.warn("SMS_PROVIDER=console — codes are printed here, not texted.");

  const handle = await createDb({ databaseUrl: config.databaseUrl, pgliteDir: config.pgliteDir });
  await handle.migrate();

  const ctx: AppContext = {
    config,
    db: handle.db,
    dbKind: handle.kind,
    sms: createSmsProvider(config, logger),
    logger,
    now: () => new Date(),
  };
  return { ctx, handle };
}
