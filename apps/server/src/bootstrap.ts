import path from "node:path";
import { pino, type Logger } from "pino";
import { loadConfig, type Config } from "./config";
import type { AppContext } from "./context";
import { createDb, type DbHandle } from "./db/client";
import { FanoutBus } from "./lib/bus";
import { ConsolePushSender, ExpoPushSender, FcmPushSender, RoutingPushSender, parseServiceAccount, type PushSender } from "./lib/push";
import { LocalStorage } from "./lib/storage";
import { DevPaymentProvider, StripePaymentProvider, type PaymentProvider } from "./payments/provider";
import { createMailer } from "./lib/mail";
import { createGoogleAwareMailer } from "./modules/integrations/google-mail";
import { createSmsProvider } from "./sms";
import { registerAllJobs } from "./jobs";

export function createPaymentProvider(config: Config): PaymentProvider {
  return config.stripe.secretKey
    ? new StripePaymentProvider(config.stripe.secretKey, config.stripe.webhookSecret!)
    : new DevPaymentProvider(config.publicUrl);
}

export function createLogger(config: Config): Logger {
  return pino({
    level: process.env.LOG_LEVEL ?? (config.isProd ? "info" : "debug"),
    redact: ["password", "code", "refreshToken", "accessToken"],
    ...(!config.isProd && { transport: { target: "pino-pretty", options: { colorize: true, translateTime: "HH:MM:ss", ignore: "pid,hostname" } } }),
  });
}

/** Builds the shared context used by the API entry point and the scripts. */
export async function bootstrap(overrides: Partial<Config> = {}): Promise<{ ctx: AppContext; handle: DbHandle; bus: FanoutBus }> {
  const config = { ...loadConfig(), ...overrides };
  const logger = createLogger(config);

  if (!config.databaseUrl) logger.warn(`DATABASE_URL not set - using embedded Postgres (PGlite) in ${config.pgliteDir}. Development only.`);
  if (config.jwtAccessSecret.startsWith("dev-only")) logger.warn("Using development secrets. Set JWT_ACCESS_SECRET, OTP_PEPPER and DATA_ENCRYPTION_KEY before deploying.");
  if (config.sms.provider === "console") logger.warn("SMS_PROVIDER=console - codes are printed here, not texted.");
  if (!config.stripe.secretKey) logger.warn(`STRIPE_SECRET_KEY not set - card payments use the test page at ${config.publicUrl}/dev/pay/...`);

  const handle = await createDb({ databaseUrl: config.databaseUrl, pgliteDir: config.pgliteDir });
  await handle.migrate();

  const bus = new FanoutBus();
  const ctx: AppContext = {
    config,
    db: handle.db,
    dbKind: handle.kind,
    sms: createSmsProvider(config, logger),
    mail: createMailer(config), // wrapped below with the Google-connected mailer, once ctx exists
    push: createPushSender(config, logger),
    payments: createPaymentProvider(config),
    storage: new LocalStorage(path.resolve(config.uploadsDir), config.publicUrl, config.jwtAccessSecret),
    bus,
    logger,
    now: () => new Date(),
  };
  ctx.mail = createGoogleAwareMailer(ctx, ctx.mail);
  registerAllJobs();
  return { ctx, handle, bus };
}

function createPushSender(config: Config, logger: Logger): PushSender {
  const expo = new ExpoPushSender(logger, config.push.expoAccessToken);
  if (config.push.provider === "fcm") return new RoutingPushSender(expo, new FcmPushSender(logger, parseServiceAccount(config.push.fcmServiceAccount!)));
  return config.push.provider === "expo" ? expo : new ConsolePushSender(logger);
}
