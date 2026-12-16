import { eq } from "drizzle-orm";
import { jwtVerify, SignJWT } from "jose";
import type { AppContext } from "../../context";
import { adminCredentials, users } from "../../db/schema";
import { AppError } from "../../lib/errors";
import { audit } from "./admin.service";
import { issueSession, type IssueOpts } from "./session.service";

const ISSUER = "petals";
const AUDIENCE = "admin_google_login";
const SCOPE = "https://www.googleapis.com/auth/userinfo.email";
const key = (ctx: AppContext) => new TextEncoder().encode(ctx.config.jwtAccessSecret);
const callbackUrl = (ctx: AppContext) => `${ctx.config.publicUrl}/v1/admin/auth/google/callback`;

async function signState(ctx: AppContext): Promise<string> {
  const now = Math.floor(ctx.now().getTime() / 1000);
  return new SignJWT({}).setProtectedHeader({ alg: "HS256" }).setIssuer(ISSUER).setAudience(AUDIENCE).setIssuedAt(now).setExpirationTime(now + 10 * 60).sign(key(ctx));
}

async function verifyState(ctx: AppContext, token: string): Promise<void> {
  await jwtVerify(token, key(ctx), { issuer: ISSUER, audience: AUDIENCE, algorithms: ["HS256"], currentDate: ctx.now() });
}

export function googleLoginConfigured(ctx: AppContext): boolean {
  return !!ctx.config.google;
}

/** The URL to send the browser to start "Sign in with Google" on the admin login page. */
export async function adminGoogleLoginUrl(ctx: AppContext): Promise<string> {
  if (!ctx.config.google) throw new AppError(400, "not_configured", "Google isn't set up on this server (GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET)");
  const params = new URLSearchParams({
    client_id: ctx.config.google.clientId,
    redirect_uri: callbackUrl(ctx),
    response_type: "code",
    scope: SCOPE,
    prompt: "select_account",
    state: await signState(ctx),
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${params}`;
}

type LoginResult = { ok: true; session: Awaited<ReturnType<typeof issueSession>> } | { ok: false; reason: "invalid_state" | "exchange_failed" | "no_account" };

/**
 * Exchanges the code Google sent back for an identity, and signs straight in (no password, no
 * authenticator code) when it matches an existing, fully set-up admin account. Never creates one.
 */
export async function adminGoogleLoginCallback(ctx: AppContext, input: { code?: string; state?: string; error?: string }, opts: IssueOpts): Promise<LoginResult> {
  if (input.error || !input.code || !input.state || !ctx.config.google) return { ok: false, reason: "invalid_state" };
  try {
    await verifyState(ctx, input.state);
  } catch {
    return { ok: false, reason: "invalid_state" };
  }

  try {
    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ code: input.code, client_id: ctx.config.google.clientId, client_secret: ctx.config.google.clientSecret, redirect_uri: callbackUrl(ctx), grant_type: "authorization_code" }),
      signal: AbortSignal.timeout(10_000),
    });
    const tokenJson = (await tokenRes.json().catch(() => null)) as { access_token?: string } | null;
    if (!tokenRes.ok || !tokenJson?.access_token) return { ok: false, reason: "exchange_failed" };

    const who = await fetch("https://www.googleapis.com/oauth2/v2/userinfo", { headers: { Authorization: `Bearer ${tokenJson.access_token}` }, signal: AbortSignal.timeout(10_000) });
    const whoJson = (await who.json().catch(() => null)) as { email?: string; verified_email?: boolean } | null;
    if (!who.ok || !whoJson?.email || !whoJson.verified_email) return { ok: false, reason: "exchange_failed" };

    const user = await ctx.db.query.users.findFirst({ where: eq(users.email, whoJson.email.toLowerCase()) });
    const cred = user?.role === "admin" ? await ctx.db.query.adminCredentials.findFirst({ where: eq(adminCredentials.userId, user.id) }) : undefined;
    if (!user || !cred || user.status === "suspended") {
      await audit(ctx, { action: "admin.google_login_failed", meta: { email: whoJson.email, reason: "no_account" }, ip: opts.ip });
      return { ok: false, reason: "no_account" };
    }

    const [signedIn] = await ctx.db.update(users).set({ lastLoginAt: ctx.now() }).where(eq(users.id, user.id)).returning();
    await audit(ctx, { actorId: user.id, actorRole: cred.adminRole, action: "admin.google_login", ip: opts.ip });
    return { ok: true, session: await issueSession(ctx, signedIn!, opts) };
  } catch (err) {
    ctx.logger.error({ err }, "admin google login: callback failed");
    return { ok: false, reason: "exchange_failed" };
  }
}
