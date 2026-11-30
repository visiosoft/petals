import type { Logger } from "pino";
import type { Config } from "./config";
import type { Db } from "./db/client";
import type { SmsProvider } from "./sms";

/** Everything a request handler needs. Passed in, so tests can swap any part. */
export interface AppContext {
  config: Config;
  db: Db;
  dbKind: "postgres" | "pglite";
  sms: SmsProvider;
  logger: Logger;
  now: () => Date;
}
