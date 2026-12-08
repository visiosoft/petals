/**
 * Approves a made-up partner so the office flow (assign, run the job, pay out) can be tried without
 * the partner app. Add the partner in the admin first.
 *   node --import tsx src/scripts/approve-test-partner.ts --phone "(310) 555-0177"
 * Only works for 555-01XX numbers, which are reserved for fiction, so a real applicant can never skip review.
 */
import { parseArgs } from "node:util";
import { and, eq } from "drizzle-orm";
import { normalizePhone } from "@petals/shared";
import { bootstrap } from "../bootstrap";
import { partnerProfiles, services, users, zones } from "../db/schema";
import { audit } from "../modules/auth/admin.service";

const { values } = parseArgs({ options: { phone: { type: "string" } } });
const phone = normalizePhone(values.phone ?? "");
if (!phone || !/^\+1\d{3}55501\d{2}$/.test(phone)) throw new Error("Give a test number ending 555-01XX, for example (310) 555-0177");

const { ctx, handle } = await bootstrap();
try {
  const user = await ctx.db.query.users.findFirst({ where: and(eq(users.phone, phone), eq(users.role, "partner")) });
  if (!user) throw new Error("No partner with that number. Add them in the admin first (Partners, Add partner).");
  const skills = (await ctx.db.select({ slug: services.slug }).from(services)).map((s) => s.slug);
  const zoneIds = (await ctx.db.select({ id: zones.id }).from(zones)).map((z) => z.id);
  await ctx.db
    .update(partnerProfiles)
    .set({ skills, zoneIds, applicationStatus: "approved", availability: { days: [0, 1, 2, 3, 4, 5, 6], from: "07:00", to: "21:00", maxJobsPerDay: 4, maxKm: 50, breakMin: 30, autoAccept: false } })
    .where(eq(partnerProfiles.userId, user.id));
  await ctx.db.update(users).set({ status: "active" }).where(eq(users.id, user.id));
  await audit(ctx, { actorRole: "system", action: "partner.test_approved", entity: "user", entityId: user.id });
  console.log(`\nApproved test partner ${user.name} (${phone}). Suspend them in the admin when you've finished testing.\n`);
} finally {
  await handle.close();
}
