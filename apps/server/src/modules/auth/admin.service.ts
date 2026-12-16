import { and, eq, isNull } from "drizzle-orm";
import type { AdminRole } from "@petals/shared";
import type { AppContext } from "../../context";
import { adminCredentials, auditLog, refreshTokens, users, type User } from "../../db/schema";
import { decrypt, dummyPasswordHash, encrypt, hashPassword, hmacSha256, randomToken, verifyPassword } from "../../lib/crypto";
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
  // Password alone signs in for admins who turned 2FA off, and in demo mode (never in production).
  if (!ctx.config.adminRequire2fa || cred.totpDisabledAt) {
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
 * An admin turns two-step verification off or on for their own sign-in. Turning it off needs the
 * password (and a current code if it's set up), so an unattended screen isn't enough.
 * Turning it back on shows a new QR code at the next sign-in.
 */
export async function setOwnTwoFactor(ctx: AppContext, userId: string, input: { enabled: boolean; password?: string; code?: string; ip?: string }) {
  const cred = await ctx.db.query.adminCredentials.findFirst({ where: eq(adminCredentials.userId, userId) });
  if (!cred) throw new AppError(404, "not_found", "Admin not found");
  if (!input.enabled) {
    if (!input.password || !(await verifyPassword(input.password, cred.passwordHash))) throw new AppError(400, "invalid_credentials", "Password is wrong");
    if (cred.totpEnabledAt && cred.totpSecretEnc) {
      const secret = decrypt(cred.totpSecretEnc, ctx.config.dataEncryptionKey);
      if (verifyTotp(secret, input.code ?? "", { nowMs: ctx.now().getTime(), afterStep: cred.lastTotpStep }) === null) throw new AppError(400, "otp_invalid", "Wrong code");
    }
  }
  await ctx.db
    .update(adminCredentials)
    .set(input.enabled ? { totpDisabledAt: null } : { totpDisabledAt: ctx.now(), totpSecretEnc: null, totpEnabledAt: null, lastTotpStep: null })
    .where(eq(adminCredentials.userId, userId));
  await audit(ctx, { actorId: userId, actorRole: cred.adminRole, action: input.enabled ? "admin.2fa_turned_on" : "admin.2fa_turned_off", entity: "user", entityId: userId, ip: input.ip });
}

/** An admin changes their own password. Every signed-in device, including this one, has to sign in again. */
export async function changeOwnPassword(ctx: AppContext, userId: string, input: { currentPassword: string; newPassword: string; ip?: string }) {
  const cred = await ctx.db.query.adminCredentials.findFirst({ where: eq(adminCredentials.userId, userId) });
  if (!cred) throw new AppError(404, "not_found", "Admin not found");
  if (!(await verifyPassword(input.currentPassword, cred.passwordHash))) throw new AppError(400, "invalid_credentials", "Current password is wrong");
  await ctx.db.update(adminCredentials).set({ passwordHash: await hashPassword(input.newPassword) }).where(eq(adminCredentials.userId, userId));
  await ctx.db.update(refreshTokens).set({ revokedAt: ctx.now() }).where(and(eq(refreshTokens.userId, userId), isNull(refreshTokens.revokedAt)));
  await audit(ctx, { actorId: userId, actorRole: cred.adminRole, action: "admin.password_changed", entity: "user", entityId: userId, ip: input.ip });
}

/** An admin changes the email they sign in with. Needs the password, so an unattended screen isn't enough. */
export async function changeOwnEmail(ctx: AppContext, userId: string, input: { password: string; email: string; ip?: string }) {
  const cred = await ctx.db.query.adminCredentials.findFirst({ where: eq(adminCredentials.userId, userId) });
  const user = await ctx.db.query.users.findFirst({ where: eq(users.id, userId) });
  if (!cred || !user) throw new AppError(404, "not_found", "Admin not found");
  if (!(await verifyPassword(input.password, cred.passwordHash))) throw new AppError(400, "invalid_credentials", "Password is wrong");
  const other = await ctx.db.query.users.findFirst({ where: eq(users.email, input.email) });
  if (other && other.id !== userId) throw new AppError(409, "email_taken", "An account with this email already exists");
  await ctx.db.update(users).set({ email: input.email }).where(eq(users.id, userId));
  await audit(ctx, { actorId: userId, actorRole: cred.adminRole, action: "admin.email_changed", entity: "user", entityId: userId, meta: { from: user.email, to: input.email }, ip: input.ip });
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
      ...(input.reset2fa && { totpSecretEnc: null, totpEnabledAt: null, totpDisabledAt: null, lastTotpStep: null }),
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

const RESET_TOKEN_TTL_MS = 60 * 60 * 1000; // 1 hour
const hashResetToken = (ctx: AppContext, token: string) => hmacSha256(ctx.config.otpPepper, `admin_reset:${token}`);

/** Emails a one-time link to set a new password. Always succeeds, so a stranger can't learn whether the email exists. */
export async function requestPasswordReset(ctx: AppContext, email: string): Promise<void> {
  const user = await ctx.db.query.users.findFirst({ where: eq(users.email, email) });
  if (!user || user.role !== "admin" || !ctx.mail.enabled) return;
  await issuePasswordSetLink(ctx, { userId: user.id, email, name: user.name ?? "there", isNewAccount: false });
  await audit(ctx, { actorId: user.id, actorRole: "admin", action: "admin.password_reset_requested", entity: "user", entityId: user.id });
}

/** Stores a fresh one-time token for this admin and emails them the link to use it. Caller checks ctx.mail.enabled first. */
export async function issuePasswordSetLink(ctx: AppContext, input: { userId: string; email: string; name: string; isNewAccount: boolean }): Promise<void> {
  const token = randomToken(32);
  await ctx.db
    .update(adminCredentials)
    .set({ resetTokenHash: hashResetToken(ctx, token), resetTokenExpiresAt: new Date(ctx.now().getTime() + RESET_TOKEN_TTL_MS) })
    .where(eq(adminCredentials.userId, input.userId));
  const link = `${ctx.config.adminWebUrl}/reset-password?token=${token}`;
  await ctx.mail.send({
    to: input.email,
    subject: input.isNewAccount ? "Set your Petals admin password" : "Reset your Petals admin password",
    text: [
      `Hi ${input.name},`,
      "",
      input.isNewAccount ? "An account has been created for you in Petals admin. Set your password to get started:" : "Set a new password for your Petals admin account:",
      "",
      link,
      "",
      "This link works once and expires in 1 hour. If you didn't request this, you can ignore this email.",
    ].join("\n"),
  });
}

/** Completes a reset: checks the one-time token, sets the new password, and signs the person out everywhere. */
export async function completePasswordReset(ctx: AppContext, input: { token: string; password: string }): Promise<void> {
  const cred = await ctx.db.query.adminCredentials.findFirst({ where: eq(adminCredentials.resetTokenHash, hashResetToken(ctx, input.token)) });
  if (!cred || !cred.resetTokenExpiresAt || cred.resetTokenExpiresAt <= ctx.now()) throw new AppError(400, "invalid_token", "This link has expired or was already used");
  await ctx.db
    .update(adminCredentials)
    .set({ passwordHash: await hashPassword(input.password), resetTokenHash: null, resetTokenExpiresAt: null, failedAttempts: 0, lockedUntil: null })
    .where(eq(adminCredentials.userId, cred.userId));
  await ctx.db.update(refreshTokens).set({ revokedAt: ctx.now() }).where(and(eq(refreshTokens.userId, cred.userId), isNull(refreshTokens.revokedAt)));
  await audit(ctx, { actorId: cred.userId, actorRole: "admin", action: "admin.password_reset", entity: "user", entityId: cred.userId });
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
