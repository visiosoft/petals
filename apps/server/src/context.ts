import type { Logger } from "pino";
import type { Config } from "./config";
import type { Db } from "./db/client";
import type { EventBus } from "./lib/bus";
import type { PushSender } from "./lib/push";
import type { Mailer } from "./lib/mail";
import type { Storage } from "./lib/storage";
import type { PaymentProvider } from "./payments/provider";
import type { SmsProvider } from "./sms";

/** Everything a request handler needs. Passed in, so tests can swap any part. */
export interface AppContext {
  config: Config;
  db: Db;
  dbKind: "postgres" | "pglite";
  sms: SmsProvider;
  push: PushSender;
  mail: Mailer;
  payments: PaymentProvider;
  storage: Storage;
  bus: EventBus;
  logger: Logger;
  now: () => Date;
}
