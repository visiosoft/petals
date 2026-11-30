/**
 * Creates an admin account.
 *   pnpm seed:admin --email you@company.ae --name "Your Name" [--role super_admin]
 * A random password is generated and printed once, unless ADMIN_SEED_PASSWORD is set.
 * On first sign-in the admin web asks them to set up an authenticator app.
 */
import { parseArgs } from "node:util";
import { createAdminSchema } from "@petals/shared";
import { bootstrap } from "../bootstrap";
import { randomToken } from "../lib/crypto";
import { createAdmin } from "../modules/auth/admin.service";

const { values } = parseArgs({
  options: {
    email: { type: "string" },
    name: { type: "string" },
    role: { type: "string", default: "super_admin" },
  },
});

const generated = !process.env.ADMIN_SEED_PASSWORD;
const password = process.env.ADMIN_SEED_PASSWORD ?? randomToken(15);
const input = createAdminSchema.parse({ email: values.email, name: values.name, password, adminRole: values.role });

const { ctx, handle } = await bootstrap();
try {
  const user = await createAdmin(ctx, input);
  console.log(`\nAdmin created: ${user.email} (${input.adminRole})`);
  if (generated) console.log(`Temporary password (shown once): ${password}\n`);
} finally {
  await handle.close();
}
