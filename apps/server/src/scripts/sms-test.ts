/**
 * Sends one test SMS through the configured provider — use it to check that
 * Quo actually delivers to UAE numbers before relying on it for sign-in codes.
 *   pnpm sms:test +971501234567
 * Needs SMS_PROVIDER=quo, QUO_API_KEY and QUO_FROM in apps/server/.env.
 */
import { pino } from "pino";
import { normalizePhone, isUaeMobile, maskPhone } from "@petals/shared";
import { loadConfig } from "../config";
import { createSmsProvider, otpMessage } from "../sms";

const raw = process.argv[2];
const to = raw ? normalizePhone(raw) : null;
if (!to) {
  console.error("Usage: pnpm sms:test +9715XXXXXXXX");
  process.exit(1);
}

const config = loadConfig();
const logger = pino({ level: "info" });
const sms = createSmsProvider(config, logger);
if (sms.name !== "quo") console.warn("SMS_PROVIDER is not 'quo' — the message will only be printed, not sent.\n");
if (!isUaeMobile(to)) console.warn(`${maskPhone(to)} is not a UAE mobile number.\n`);

const started = Date.now();
try {
  const result = await sms.send(to, otpMessage("123456", "en") + " (test)");
  console.log(`Accepted by ${sms.name} in ${Date.now() - started} ms`, result);
  console.log("\nNow check the phone: did it arrive, how long did it take, and what sender name/number is shown?");
} catch (err) {
  console.error(`Send failed: ${(err as Error).message}`);
  process.exit(1);
}
