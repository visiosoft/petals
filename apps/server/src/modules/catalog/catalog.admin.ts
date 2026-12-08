import { and, asc, desc, eq, isNull } from "drizzle-orm";
import type { AdminRole } from "@petals/shared";
import type { AppContext } from "../../context";
import { addons, adminCredentials, auditLog, promotions, refreshTokens, services, timeRules, users, zones } from "../../db/schema";
import { randomToken } from "../../lib/crypto";
import { AppError } from "../../lib/errors";
import { audit, createAdmin } from "../auth/admin.service";

type Admin = { id: string; adminRole: AdminRole };
const log = (ctx: AppContext, a: Admin, action: string, entity: string, entityId: string, meta?: unknown) =>
  audit(ctx, { actorId: a.id, actorRole: a.adminRole, action, entity, entityId, meta });

// Services, add-ons and time rules. "Changes apply to new bookings only":
// bookings store their own price breakdown, so editing here never changes them.

export async function adminCatalog(ctx: AppContext) {
  const [svc, add, rules, zns] = await Promise.all([
    ctx.db.select().from(services).orderBy(asc(services.category), asc(services.sortOrder)),
    ctx.db.select().from(addons).orderBy(asc(addons.sortOrder)),
    ctx.db.select().from(timeRules).orderBy(asc(timeRules.createdAt)),
    ctx.db.select().from(zones).orderBy(asc(zones.nameEn)),
  ]);
  return { services: svc.map((s) => ({ ...s, addons: add.filter((a) => a.serviceId === s.id) })), timeRules: rules, zones: zns };
}

export async function saveService(ctx: AppContext, a: Admin, input: Partial<typeof services.$inferInsert> & { slug: string; nameEn: string; nameEs: string; rateFils: number; category: "home" | "business" }, id?: string) {
  if (input.minHours != null && input.maxHours != null && input.minHours > input.maxHours) throw new AppError(400, "invalid_hours", "Min hours is above max hours");
  const [row] = id
    ? await ctx.db.update(services).set(input).where(eq(services.id, id)).returning()
    : await ctx.db.insert(services).values(input).returning();
  if (!row) throw new AppError(404, "not_found", "Service not found");
  await log(ctx, a, id ? "pricing.service_updated" : "pricing.service_created", "service", row.id, input);
  return row;
}

export async function saveAddon(ctx: AppContext, a: Admin, input: Partial<typeof addons.$inferInsert> & { serviceId: string; nameEn: string; nameEs: string; priceFils: number }, id?: string) {
  const [row] = id ? await ctx.db.update(addons).set(input).where(eq(addons.id, id)).returning() : await ctx.db.insert(addons).values(input).returning();
  if (!row) throw new AppError(404, "not_found", "Add-on not found");
  await log(ctx, a, id ? "pricing.addon_updated" : "pricing.addon_created", "addon", row.id, input);
  return row;
}

export async function saveTimeRule(ctx: AppContext, a: Admin, input: Partial<typeof timeRules.$inferInsert> & { name: string; startTime: string; endTime: string; pctBps: number }, id?: string) {
  if (input.startTime >= input.endTime) throw new AppError(400, "invalid_hours", "End time must be after start time");
  const [row] = id ? await ctx.db.update(timeRules).set(input).where(eq(timeRules.id, id)).returning() : await ctx.db.insert(timeRules).values(input).returning();
  if (!row) throw new AppError(404, "not_found", "Rule not found");
  await log(ctx, a, id ? "pricing.rule_updated" : "pricing.rule_created", "time_rule", row.id, input);
  return row;
}

export async function deleteTimeRule(ctx: AppContext, a: Admin, id: string) {
  await ctx.db.delete(timeRules).where(eq(timeRules.id, id));
  await log(ctx, a, "pricing.rule_deleted", "time_rule", id);
}

export async function saveZone(ctx: AppContext, a: Admin, input: Partial<typeof zones.$inferInsert> & { slug: string; nameEn: string; nameEs: string; lat: number; lng: number }, id?: string) {
  const [row] = id ? await ctx.db.update(zones).set(input).where(eq(zones.id, id)).returning() : await ctx.db.insert(zones).values(input).returning();
  if (!row) throw new AppError(404, "not_found", "Zone not found");
  await log(ctx, a, id ? "zone.updated" : "zone.created", "zone", row.id, input);
  return row;
}

// ── Promotions ───────────────────────────────────────────────────────────────

export async function listPromotions(ctx: AppContext) {
  // Affiliate codes are managed on their own page.
  return ctx.db.select().from(promotions).where(isNull(promotions.affiliateId)).orderBy(desc(promotions.createdAt));
}

export async function savePromotion(ctx: AppContext, a: Admin, input: Partial<typeof promotions.$inferInsert> & { code: string; description: string; type: "percent" | "fixed" }, id?: string) {
  const values = { ...input, code: input.code.trim().toUpperCase() };
  if (values.type === "percent" && !(values.percentBps && values.percentBps > 0 && values.percentBps <= 10_000)) throw new AppError(400, "invalid_percent", "Percent must be 1–100");
  if (values.type === "fixed" && !(values.amountFils && values.amountFils > 0)) throw new AppError(400, "invalid_amount", "Enter an amount");
  try {
    const [row] = id ? await ctx.db.update(promotions).set(values).where(and(eq(promotions.id, id), isNull(promotions.affiliateId))).returning() : await ctx.db.insert(promotions).values(values).returning();
    if (!row) throw new AppError(404, "not_found", "Promotion not found");
    await log(ctx, a, id ? "promotion.updated" : "promotion.created", "promotion", row.id, values);
    return row;
  } catch (err) {
    if (err instanceof AppError) throw err;
    throw new AppError(409, "code_taken", "That code already exists");
  }
}

// ── Staff ────────────────────────────────────────────────────────────────────

export async function listStaff(ctx: AppContext) {
  const rows = await ctx.db
    .select({ u: users, c: adminCredentials })
    .from(adminCredentials)
    .innerJoin(users, eq(users.id, adminCredentials.userId))
    .orderBy(asc(users.name));
  return rows.map(({ u, c }) => ({ id: u.id, name: u.name, email: u.email, status: u.status, adminRole: c.adminRole, twoFactor: !!c.totpEnabledAt, twoFactorOff: !!c.totpDisabledAt, lastLoginAt: u.lastLoginAt, createdAt: u.createdAt }));
}

/**
 * Creates a staff account and emails the sign-in details. The temporary password is also
 * returned, to hand over by another route if the email could not be sent.
 */
export async function inviteStaff(ctx: AppContext, a: Admin, input: { email: string; name: string; adminRole: AdminRole }) {
  const password = randomToken(15);
  const user = await createAdmin(ctx, { ...input, password }, a.id);
  let emailed = false;
  if (ctx.mail.enabled) {
    try {
      await ctx.mail.send({
        to: input.email,
        subject: "Your Petals admin sign-in",
        text: [
          `Hi ${input.name},`,
          "",
          "An account has been created for you in Petals admin.",
          "",
          `Sign in: ${ctx.config.adminWebUrl}`,
          `Email: ${input.email}`,
          `Temporary password: ${password}`,
          "",
          "After signing in, open Settings > Staff and change your password.",
          "Don't forward this email.",
        ].join("\n"),
      });
      emailed = true;
    } catch (err) {
      ctx.logger.error({ err, userId: user.id }, "Could not email sign-in details");
    }
  }
  return { id: user.id, email: user.email, temporaryPassword: password, emailed };
}

export async function updateStaff(ctx: AppContext, a: Admin, id: string, input: { adminRole?: AdminRole; disabled?: boolean }) {
  if (id === a.id && (input.disabled || (input.adminRole && input.adminRole !== "super_admin"))) throw new AppError(400, "cannot_change_self", "You can't demote or disable yourself");
  if (input.adminRole) await ctx.db.update(adminCredentials).set({ adminRole: input.adminRole }).where(eq(adminCredentials.userId, id));
  if (input.disabled != null) await ctx.db.update(users).set({ status: input.disabled ? "suspended" : "active" }).where(eq(users.id, id));
  await log(ctx, a, "staff.updated", "user", id, input);
}

/**
 * Removes a staff account: no more sign-in, and the email can be invited again.
 * The person's row stays so past actions still show who did them.
 */
export async function deleteStaff(ctx: AppContext, a: Admin, id: string) {
  if (id === a.id) throw new AppError(400, "cannot_change_self", "You can't delete yourself");
  const user = await ctx.db.query.users.findFirst({ where: and(eq(users.id, id), eq(users.role, "admin")) });
  const [removed] = user ? await ctx.db.delete(adminCredentials).where(eq(adminCredentials.userId, id)).returning() : [];
  if (!user || !removed) throw new AppError(404, "not_found", "Staff member not found");
  await ctx.db.update(users).set({ email: null, status: "suspended" }).where(eq(users.id, id));
  await ctx.db.update(refreshTokens).set({ revokedAt: ctx.now() }).where(and(eq(refreshTokens.userId, id), isNull(refreshTokens.revokedAt)));
  await log(ctx, a, "staff.deleted", "user", id, { email: user.email, adminRole: removed.adminRole });
}

export async function listAudit(ctx: AppContext, limit = 200) {
  return ctx.db
    .select({ a: auditLog, actor: users.name })
    .from(auditLog)
    .leftJoin(users, eq(users.id, auditLog.actorId))
    .orderBy(desc(auditLog.at))
    .limit(limit);
}
