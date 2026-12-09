import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pino } from "pino";
import { loadConfig } from "../src/config";
import type { AppContext } from "../src/context";
import { createDb } from "../src/db/client";
import { RecordingBus } from "../src/lib/bus";
import { ConsolePushSender } from "../src/lib/push";
import { LocalStorage } from "../src/lib/storage";
import { DevPaymentProvider } from "../src/payments/provider";
import { ConsoleSmsProvider, type SmsProvider } from "../src/sms";
import type { Mailer } from "../src/lib/mail";
import { createApp } from "../src/app";
import { registerAllJobs } from "../src/jobs";

export async function createTestApp(opts: { sms?: SmsProvider; env?: Record<string, string>; mail?: Mailer } = {}) {
  const config = loadConfig({ NODE_ENV: "test", CORS_ORIGINS: "http://localhost:5173", ...opts.env });
  const handle = await createDb({ pgliteDir: "memory://" });
  await handle.migrate();
  const clock = { now: new Date("2026-12-01T08:00:00Z") };
  const sms = opts.sms ?? new ConsoleSmsProvider();
  const bus = new RecordingBus();
  const push = new ConsolePushSender();
  const ctx: AppContext = {
    config,
    db: handle.db,
    dbKind: handle.kind,
    sms,
    mail: opts.mail ?? { enabled: false, send: async () => {} },
    push,
    payments: new DevPaymentProvider(config.publicUrl),
    storage: new LocalStorage(mkdtempSync(path.join(tmpdir(), "petals-test-")), config.publicUrl, config.jwtAccessSecret),
    bus,
    logger: pino({ level: "silent" }),
    now: () => clock.now,
  };
  registerAllJobs();
  const advance = (seconds: number) => {
    clock.now = new Date(clock.now.getTime() + seconds * 1000);
  };
  const setNow = (iso: string) => {
    clock.now = new Date(iso);
  };
  return { ctx, app: createApp(ctx), handle, clock, advance, setNow, bus, push };
}

/** Last code "sent" by the console SMS provider. */
export function lastCode(sms: SmsProvider): string {
  const sent = (sms as ConsoleSmsProvider).sent;
  const body = sent[sent.length - 1]?.body ?? "";
  return /(\d{6})/.exec(body)?.[1] ?? "";
}
