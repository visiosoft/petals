import { and, count, desc, eq, gt, isNull } from "drizzle-orm";
import { maskPhone, type AppRole, type Locale } from "@petals/shared";
import type { AppContext } from "../../context";
import { otpCodes, users, type User } from "../../db/schema";
import { hmacSha256, randomOtp, safeEqualHex } from "../../lib/crypto";
import { AppError } from "../../lib/errors";
import { otpMessage, SmsSendError } from "../../sms";

const MAX_PER_IP_PER_HOUR = 30;

const purposeFor = (role: AppRole): "login_customer" | "login_partner" => (role === "customer" ? "login_customer" : "login_partner");
const hashCode = (ctx: AppContext, phone: string, purpose: string, code: string) =>
  hmacSha256(ctx.config.otpPepper, `${phone}:${purpose}:${code}`);

/**
 * Sends a 6-digit sign-in code by SMS.
 * Limits: one code per OTP_RESEND_SECONDS, OTP_MAX_PER_HOUR per phone, 30 per hour per IP.
 */
export async function requestOtp(ctx: AppContext, input: { phone: string; role: AppRole; locale: Locale; email?: string; ip?: string }) {
  const { phone, role, locale, ip } = input;
  const purpose = purposeFor(role);
  const now = ctx.now();
  const hourAgo = new Date(now.getTime() - 3600_000);

  const recent = await ctx.db
    .select({ createdAt: otpCodes.createdAt })
    .from(otpCodes)
    .where(and(eq(otpCodes.phone, phone), eq(otpCodes.purpose, purpose), gt(otpCodes.createdAt, hourAgo)))
    .orderBy(desc(otpCodes.createdAt));

  const last = recent[0];
  if (last) {
    const waitMs = last.createdAt.getTime() + ctx.config.otp.resendSeconds * 1000 - now.getTime();
    if (waitMs > 0) {
      const seconds = Math.ceil(waitMs / 1000);
      throw new AppError(429, "rate_limited", "Please wait before asking for another code", { retryAfterSeconds: seconds });
    }
  }
  if (recent.length >= ctx.config.otp.maxPerHour) {
    const oldest = recent[recent.length - 1]!;
    const seconds = Math.max(1, Math.ceil((oldest.createdAt.getTime() + 3600_000 - now.getTime()) / 1000));
    throw new AppError(429, "rate_limited", "Too many codes requested", { retryAfterSeconds: seconds });
  }
  if (ip) {
    const [ipCount] = await ctx.db.select({ n: count() }).from(otpCodes).where(and(eq(otpCodes.ip, ip), gt(otpCodes.createdAt, hourAgo)));
    if ((ipCount?.n ?? 0) >= MAX_PER_IP_PER_HOUR) {
      throw new AppError(429, "rate_limited", "Too many codes from this network", { retryAfterSeconds: 3600 });
    }
  }

  // Any older unused code for this phone stops working.
  await ctx.db
    .update(otpCodes)
    .set({ consumedAt: now })
    .where(and(eq(otpCodes.phone, phone), eq(otpCodes.purpose, purpose), isNull(otpCodes.consumedAt)));

  // The store reviewer's number has a fixed code and is never texted. All limits still apply.
  const fixed = ctx.config.review?.phone === phone ? ctx.config.review.code : ctx.config.testPhones.get(phone);
  const reviewer = fixed ? { code: fixed } : undefined;
  const code = reviewer?.code ?? randomOtp();

  // Where to fall back to by email if texting fails: what's on file for this phone, or the address they just gave us.
  const existingUser = await ctx.db.query.users.findFirst({ where: and(eq(users.phone, phone), eq(users.role, role)) });
  const emailFallback = existingUser?.email ?? input.email;

  const [row] = await ctx.db
    .insert(otpCodes)
    .values({
      phone,
      purpose,
      codeHash: hashCode(ctx, phone, purpose, code),
      expiresAt: new Date(now.getTime() + ctx.config.otp.ttlSeconds * 1000),
      ip,
      createdAt: now,
    })
    .returning({ id: otpCodes.id });

  let emailedTo: string | undefined;
  if (!reviewer) {
    try {
      const result = await ctx.sms.send(phone, otpMessage(code, locale));
      ctx.logger.info({ to: maskPhone(phone), provider: ctx.sms.name, messageId: result.providerMessageId }, "otp sent");
    } catch (err) {
      ctx.logger.error({ err, to: maskPhone(phone), provider: ctx.sms.name }, "otp sms failed");
      if (ctx.mail.enabled && emailFallback) {
        try {
          await ctx.mail.send({ to: emailFallback, subject: "Your Petals sign-in code", text: `Your code is ${code}. It expires in ${Math.round(ctx.config.otp.ttlSeconds / 60)} minutes.` });
          emailedTo = emailFallback;
          ctx.logger.info({ to: emailFallback }, "otp emailed (sms failed)");
        } catch (mailErr) {
          ctx.logger.error({ err: mailErr }, "otp fallback email also failed");
        }
      }
      if (!emailedTo) {
        await ctx.db.delete(otpCodes).where(eq(otpCodes.id, row!.id)); // don't count a failed send against the limits
        const detail = err instanceof SmsSendError ? err.message : "SMS provider error";
        throw new AppError(502, "sms_failed", ctx.config.isProd ? "Could not send the code" : detail);
      }
    }
  }
  if (emailedTo) await ctx.db.update(otpCodes).set({ emailedTo }).where(eq(otpCodes.id, row!.id));

  return {
    sent: true as const,
    channel: emailedTo ? ("email" as const) : ("sms" as const),
    expiresInSeconds: ctx.config.otp.ttlSeconds,
    resendInSeconds: ctx.config.otp.resendSeconds,
    ...(!reviewer && ctx.sms.name === "console" && !ctx.config.isProd && { devCode: code }),
  };
}

/** Checks the code. On success, finds or creates the account for this phone + role. */
export async function verifyOtp(
  ctx: AppContext,
  input: { phone: string; role: AppRole; code: string; locale?: Locale },
): Promise<{ user: User; isNew: boolean }> {
  const { phone, role, code } = input;
  const purpose = purposeFor(role);
  const now = ctx.now();

  const row = await ctx.db.query.otpCodes.findFirst({
    where: and(eq(otpCodes.phone, phone), eq(otpCodes.purpose, purpose), isNull(otpCodes.consumedAt)),
    orderBy: desc(otpCodes.createdAt),
  });
  if (!row || row.expiresAt <= now) throw new AppError(400, "otp_expired", "Code expired; request a new one");
  if (row.attempts >= ctx.config.otp.maxAttempts) throw new AppError(429, "otp_too_many_attempts", "Too many attempts; request a new code");

  if (!safeEqualHex(row.codeHash, hashCode(ctx, phone, purpose, code))) {
    const attempts = row.attempts + 1;
    await ctx.db
      .update(otpCodes)
      .set({ attempts, ...(attempts >= ctx.config.otp.maxAttempts && { consumedAt: now }) })
      .where(eq(otpCodes.id, row.id));
    if (attempts >= ctx.config.otp.maxAttempts) throw new AppError(429, "otp_too_many_attempts", "Too many attempts; request a new code");
    throw new AppError(400, "otp_invalid", "Wrong code");
  }

  // Mark used; the `isNull` guard means two simultaneous verifies can't both succeed.
  const used = await ctx.db
    .update(otpCodes)
    .set({ consumedAt: now })
    .where(and(eq(otpCodes.id, row.id), isNull(otpCodes.consumedAt)))
    .returning({ id: otpCodes.id });
  if (used.length === 0) throw new AppError(400, "otp_expired", "Code already used");

  // The code may have gone by email (SMS was down); remember that address once, if they had none saved.
  const emailedTo = row.emailedTo ?? undefined;

  const existing = await ctx.db.query.users.findFirst({ where: and(eq(users.phone, phone), eq(users.role, role)) });
  if (existing) {
    if (existing.status === "suspended") throw new AppError(403, "account_suspended", "Account is suspended");
    const [updated] = await ctx.db
      .update(users)
      .set({ lastLoginAt: now, ...(!existing.email && emailedTo && { email: emailedTo }) })
      .where(eq(users.id, existing.id))
      .returning();
    return { user: updated!, isNew: false };
  }

  // New partners wait for approval (documents, interview) before they get jobs.
  const [created] = await ctx.db
    .insert(users)
    .values({ phone, role, email: emailedTo, locale: input.locale ?? "en", status: role === "partner" ? "pending" : "active", lastLoginAt: now })
    .onConflictDoNothing()
    .returning();
  if (created) return { user: created, isNew: true };

  // Lost a race with a parallel sign-up — use the row that won.
  const winner = await ctx.db.query.users.findFirst({ where: and(eq(users.phone, phone), eq(users.role, role)) });
  return { user: winner!, isNew: false };
}
