import { eq } from "drizzle-orm";
import type { AdminRole } from "@petals/shared";
import type { AppContext } from "../../context";
import { adminCredentials, auditLog, users, type User } from "../../db/schema";
import { decrypt, dummyPasswordHash, encrypt, hashPassword, verifyPassword } from "../../lib/crypto";
import { AppError } from "../../lib/errors";
import { generateTotpSecret, otpauthUrl, verifyTotp } from "../../lib/totp";
import { signChallengeToken, verifyChallengeToken } from "./session.service";

const MAX_FAILED = 5;
const LOCK_MINUTES = 15;

export async function audit(
  ctx: AppContext,
  entry: { actorId?: string | null; actorRole?: string; action: string; entity?: string; entityId?: string; meta?: unknown; ip?: string },
) {
  await ctx.db.insert(auditLog).values({ ...entry, meta: entry.meta ?? null, at: ctx.now() });
}

/**
 * Step 1: email + password. Returns a challenge for step 2 (TOTP).
 * First sign-in returns a new TOTP secret to scan.
 */
export async function adminPasswordStep(ctx: AppContext, input: { email: string; password: string; ip?: string }) {
  const now = ctx.now();
  const user = await ctx.db.query.users.findFirst({ where: eq(users.email, input.email) });
  const cred = user?.role === "admin" ? await ctx.db.query.adminCredentials.findFirst({ where: eq(adminCredentials.userId, user.id) }) : undefined;

  if (!user || !cred) {
    await verifyPassword(input.password, await dummyPasswordHash()); // same timing as a real check
    await audit(ctx, { action: "admin.login_failed", meta: { email: input.email, reason: "unknown_email" }, ip: input.ip });
    throw new AppError(401, "invalid_credentials", "Email or password is wrong");
  }
  if (cred.lockedUntil && cred.lockedUntil > now) {
    const seconds = Math.ceil((cred.lockedUntil.getTime() - now.getTime()) / 1000);
    throw new AppError(429, "account_locked", "Too many failed sign-ins; try again later", { retryAfterSeconds: seconds });
  }
  if (!(await verifyPassword(input.password, cred.passwordHash))) {
    const failed = cred.failedAttempts + 1;
    await ctx.db
      .update(adminCredentials)
      .set(failed >= MAX_FAILED ? { failedAttempts: 0, lockedUntil: new Date(now.getTime() + LOCK_MINUTES * 60_000) } : { failedAttempts: failed })
      .where(eq(adminCredentials.userId, user.id));
    await audit(ctx, { actorId: user.id, actorRole: "admin", action: "admin.login_failed", meta: { reason: "bad_password", failed }, ip: input.ip });
    throw new AppError(401, "invalid_credentials", "Email or password is wrong");
  }
  if (user.status === "suspended") throw new AppError(403, "account_suspended", "Account is suspended");

  await ctx.db.update(adminCredentials).set({ failedAttempts: 0, lockedUntil: null }).where(eq(adminCredentials.userId, user.id));
  // Demo mode (never in production): password alone signs in.
  if (!ctx.config.adminRequire2fa) {
    const [signedIn] = await ctx.db.update(users).set({ lastLoginAt: now }).where(eq(users.id, user.id)).returning();
    await audit(ctx, { actorId: user.id, actorRole: cred.adminRole, action: "admin.login_no2fa", ip: input.ip });
    return { step: "done" as const, user: signedIn! };
  }
  const challengeToken = await signChallengeToken(ctx, user.id);

  if (cred.totpEnabledAt && cred.totpSecretEnc) return { step: "2fa" as const, challengeToken };

  // First sign-in: create (or re-show) the secret to scan. It only becomes active after a correct code.
  let secret: string;
  if (cred.totpSecretEnc) secret = decrypt(cred.totpSecretEnc, ctx.config.dataEncryptionKey);
  else {
    secret = generateTotpSecret();
    await ctx.db.update(adminCredentials).set({ totpSecretEnc: encrypt(secret, ctx.config.dataEncryptionKey) }).where(eq(adminCredentials.userId, user.id));
  }
  return { step: "2fa_setup" as const, challengeToken, secret, otpauthUrl: otpauthUrl(secret, input.email) };
}

/** Step 2: the authenticator code. Returns the signed-in admin. */
export async function adminTotpStep(ctx: AppContext, input: { challengeToken: string; code: string; ip?: string }): Promise<User> {
  const userId = await verifyChallengeToken(ctx, input.challengeToken);
  const cred = await ctx.db.query.adminCredentials.findFirst({ where: eq(adminCredentials.userId, userId) });
  const user = await ctx.db.query.users.findFirst({ where: eq(users.id, userId) });
  if (!cred?.totpSecretEnc || !user) throw new AppError(401, "challenge_expired", "Sign in again");

  const secret = decrypt(cred.totpSecretEnc, ctx.config.dataEncryptionKey);
  const step = verifyTotp(secret, input.code, { nowMs: ctx.now().getTime(), afterStep: cred.lastTotpStep });
  if (step === null) {
    await audit(ctx, { actorId: userId, actorRole: "admin", action: "admin.2fa_failed", ip: input.ip });
    throw new AppError(400, "otp_invalid", "Wrong code");
  }

  const firstSetup = !cred.totpEnabledAt;
  await ctx.db
    .update(adminCredentials)
    .set({ lastTotpStep: step, ...(firstSetup && { totpEnabledAt: ctx.now() }) })
    .where(eq(adminCredentials.userId, userId));
  const [updated] = await ctx.db.update(users).set({ lastLoginAt: ctx.now() }).where(eq(users.id, userId)).returning();
  await audit(ctx, { actorId: userId, actorRole: cred.adminRole, action: firstSetup ? "admin.2fa_enabled" : "admin.login", ip: input.ip });
  return updated!;
}

/**
 * Sets a new password and clears any sign-in lock. With `reset2fa`, the admin
 * sets up their authenticator again on next sign-in (e.g. a lost phone).
 */
export async function resetAdmin(ctx: AppContext, input: { email: string; password: string; reset2fa: boolean }, actorId?: string) {
  const user = await ctx.db.query.users.findFirst({ where: eq(users.email, input.email) });
  if (!user || user.role !== "admin") throw new AppError(404, "not_found", `No admin with email ${input.email}`);
  await ctx.db
    .update(adminCredentials)
    .set({
      passwordHash: await hashPassword(input.password),
      failedAttempts: 0,
      lockedUntil: null,
      ...(input.reset2fa && { totpSecretEnc: null, totpEnabledAt: null, lastTotpStep: null }),
    })
    .where(eq(adminCredentials.userId, user.id));
  await audit(ctx, {
    actorId: actorId ?? null,
    actorRole: actorId ? "admin" : "system",
    action: "admin.reset",
    entity: "user",
    entityId: user.id,
    meta: { reset2fa: input.reset2fa },
  });
  return user;
}

/** Creates an admin (used by the seed script; later by Settings › Roles). */
export async function createAdmin(ctx: AppContext, input: { email: string; name: string; password: string; adminRole: AdminRole }, actorId?: string) {
  const existing = await ctx.db.query.users.findFirst({ where: eq(users.email, input.email) });
  if (existing) throw new AppError(409, "email_taken", "An account with this email already exists");
  const passwordHash = await hashPassword(input.password);
  const [user] = await ctx.db.insert(users).values({ role: "admin", email: input.email, name: input.name, status: "active" }).returning();
  await ctx.db.insert(adminCredentials).values({ userId: user!.id, adminRole: input.adminRole, passwordHash });
  await audit(ctx, { actorId: actorId ?? null, actorRole: actorId ? "admin" : "system", action: "admin.created", entity: "user", entityId: user!.id, meta: { email: input.email, adminRole: input.adminRole } });
  return user!;
}
