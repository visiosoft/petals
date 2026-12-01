/**
 * Resets an admin's password and clears a sign-in lock.
 *   pnpm admin:reset --email you@company.ae [--reset-2fa]
 * Uses ADMIN_SEED_PASSWORD from apps/server/.env if set; otherwise generates a
 * password and prints it once. --reset-2fa makes them scan a new QR code.
 *
 * Stop `pnpm dev:server` first when using the embedded database: it can only
 * be opened by one process at a time.
 */
import { parseArgs } from "node:util";
import { z } from "zod";
import { bootstrap } from "../bootstrap";
import { randomToken } from "../lib/crypto";
import { resetAdmin } from "../modules/auth/admin.service";

const { values } = parseArgs({
  options: {
    email: { type: "string" },
    "reset-2fa": { type: "boolean", default: false },
  },
});

const email = z.string().trim().toLowerCase().email().parse(values.email);
const generated = !process.env.ADMIN_SEED_PASSWORD;
const password = process.env.ADMIN_SEED_PASSWORD ?? randomToken(15);
if (password.length < 12) throw new Error("Password must be at least 12 characters");

const { ctx, handle } = await bootstrap();
try {
  await resetAdmin(ctx, { email, password, reset2fa: values["reset-2fa"] ?? false });
  console.log(`\nReset ${email}: sign-in lock cleared${values["reset-2fa"] ? ", authenticator removed (new QR code on next sign-in)" : ""}.`);
  console.log(generated ? `New password (shown once): ${password}\n` : "Password set to ADMIN_SEED_PASSWORD from apps/server/.env.\n");
} finally {
  await handle.close();
}
