import { pino } from "pino";
import { loadConfig } from "../src/config";
import type { AppContext } from "../src/context";
import { createDb } from "../src/db/client";
import { ConsoleSmsProvider, type SmsProvider } from "../src/sms";
import { createApp } from "../src/app";

export async function createTestApp(opts: { sms?: SmsProvider } = {}) {
  const config = loadConfig({ NODE_ENV: "test", CORS_ORIGINS: "http://localhost:5173" });
  const handle = await createDb({ pgliteDir: "memory://" });
  await handle.migrate();
  const clock = { now: new Date("2026-12-01T08:00:00Z") };
  const sms = opts.sms ?? new ConsoleSmsProvider();
  const ctx: AppContext = {
    config,
    db: handle.db,
    dbKind: handle.kind,
    sms,
    logger: pino({ level: "silent" }),
    now: () => clock.now,
  };
  const advance = (seconds: number) => {
    clock.now = new Date(clock.now.getTime() + seconds * 1000);
  };
  return { ctx, app: createApp(ctx), handle, clock, advance };
}

/** Last code "sent" by the console SMS provider. */
export function lastCode(sms: SmsProvider): string {
  const sent = (sms as ConsoleSmsProvider).sent;
  const body = sent[sent.length - 1]?.body ?? "";
  return /(\d{6})/.exec(body)?.[1] ?? "";
}
