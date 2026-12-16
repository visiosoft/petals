import { eq } from "drizzle-orm";
import { jwtVerify, SignJWT } from "jose";
import type { AppContext } from "../../context";
import { googleMailConnections } from "../../db/schema";
import { decrypt, encrypt } from "../../lib/crypto";
import type { Mail, Mailer } from "../../lib/mail";
import { AppError } from "../../lib/errors";
import { audit } from "../auth/admin.service";

const ISSUER = "petals";
const AUDIENCE = "google_mail_connect";
const SCOPE = "https://www.googleapis.com/auth/gmail.send https://www.googleapis.com/auth/userinfo.email";
const key = (ctx: AppContext) => new TextEncoder().encode(ctx.config.jwtAccessSecret);
const callbackUrl = (ctx: AppContext) => `${ctx.config.publicUrl}/v1/admin/integrations/google/callback`;

/** Short-lived, signed so the callback can trust it and nobody else can connect an account on our behalf. */
async function signState(ctx: AppContext, userId: string): Promise<string> {
  const now = Math.floor(ctx.now().getTime() / 1000);
  return new SignJWT({}).setProtectedHeader({ alg: "HS256" }).setSubject(userId).setIssuer(ISSUER).setAudience(AUDIENCE).setIssuedAt(now).setExpirationTime(now + 10 * 60).sign(key(ctx));
}

async function verifyState(ctx: AppContext, token: string): Promise<string> {
  try {
    const { payload } = await jwtVerify(token, key(ctx), { issuer: ISSUER, audience: AUDIENCE, algorithms: ["HS256"], currentDate: ctx.now() });
    return payload.sub!;
  } catch {
    throw new AppError(400, "invalid_token", "That connection attempt expired. Try again.");
  }
}

export function googleMailConfigured(ctx: AppContext): boolean {
  return !!ctx.config.google;
}

/** The URL to send the admin's browser to start connecting a Google account. */
export async function googleConnectUrl(ctx: AppContext, adminUserId: string): Promise<string> {
  if (!ctx.config.google) throw new AppError(400, "not_configured", "Google isn't set up on this server (GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET)");
  const state = await signState(ctx, adminUserId);
  const params = new URLSearchParams({
    client_id: ctx.config.google.clientId,
    redirect_uri: callbackUrl(ctx),
    response_type: "code",
    scope: SCOPE,
    access_type: "offline",
    prompt: "consent", // always hand back a refresh token, even on a reconnect
    state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${params}`;
}

/** Exchanges the code Google sent back, stores the connection, and returns where to send the browser next. */
export async function googleConnectCallback(ctx: AppContext, input: { code?: string; state?: string; error?: string }): Promise<string> {
  const base = `${ctx.config.adminWebUrl}/settings?tab=integrations`;
  if (input.error || !input.code || !input.state) return `${base}&google=error`;
  let adminUserId: string;
  try {
    adminUserId = await verifyState(ctx, input.state);
  } catch {
    return `${base}&google=error`;
  }
  if (!ctx.config.google) return `${base}&google=error`;

  try {
    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code: input.code,
        client_id: ctx.config.google.clientId,
        client_secret: ctx.config.google.clientSecret,
        redirect_uri: callbackUrl(ctx),
        grant_type: "authorization_code",
      }),
      signal: AbortSignal.timeout(10_000),
    });
    const tokenJson = (await tokenRes.json().catch(() => null)) as { access_token?: string; refresh_token?: string } | null;
    if (!tokenRes.ok || !tokenJson?.refresh_token || !tokenJson.access_token) {
      ctx.logger.error({ status: tokenRes.status }, "google connect: token exchange failed (no refresh token — try disconnecting the app's access at myaccount.google.com and reconnecting)");
      return `${base}&google=error`;
    }

    const who = await fetch("https://www.googleapis.com/oauth2/v2/userinfo", { headers: { Authorization: `Bearer ${tokenJson.access_token}` }, signal: AbortSignal.timeout(10_000) });
    const whoJson = (await who.json().catch(() => null)) as { email?: string } | null;
    if (!who.ok || !whoJson?.email) return `${base}&google=error`;

    await ctx.db
      .insert(googleMailConnections)
      .values({ id: "default", email: whoJson.email, refreshTokenEnc: encrypt(tokenJson.refresh_token, ctx.config.dataEncryptionKey), connectedByUserId: adminUserId, updatedAt: ctx.now() })
      .onConflictDoUpdate({ target: googleMailConnections.id, set: { email: whoJson.email, refreshTokenEnc: encrypt(tokenJson.refresh_token, ctx.config.dataEncryptionKey), connectedByUserId: adminUserId, updatedAt: ctx.now() } });
    await audit(ctx, { actorId: adminUserId, actorRole: "admin", action: "integrations.google_connected", entity: "google_mail_connections", entityId: "default", meta: { email: whoJson.email } });
    return `${base}&google=connected`;
  } catch (err) {
    ctx.logger.error({ err }, "google connect: callback failed");
    return `${base}&google=error`;
  }
}

export async function googleMailStatus(ctx: AppContext): Promise<{ connected: boolean; email?: string }> {
  const row = await ctx.db.query.googleMailConnections.findFirst({ where: eq(googleMailConnections.id, "default") });
  return row ? { connected: true, email: row.email } : { connected: false };
}

export async function googleMailDisconnect(ctx: AppContext, adminUserId: string): Promise<void> {
  await ctx.db.delete(googleMailConnections).where(eq(googleMailConnections.id, "default"));
  await audit(ctx, { actorId: adminUserId, actorRole: "admin", action: "integrations.google_disconnected", entity: "google_mail_connections", entityId: "default" });
}

async function refreshAccessToken(ctx: AppContext, refreshToken: string): Promise<string> {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ refresh_token: refreshToken, client_id: ctx.config.google!.clientId, client_secret: ctx.config.google!.clientSecret, grant_type: "refresh_token" }),
    signal: AbortSignal.timeout(10_000),
  });
  const json = (await res.json().catch(() => null)) as { access_token?: string } | null;
  if (!res.ok || !json?.access_token) throw new Error(`Google token refresh failed (${res.status}) — the connection may need to be redone in Settings`);
  return json.access_token;
}

function buildRawMessage(from: string, mail: Mail): string {
  const message = [`From: ${from}`, `To: ${mail.to}`, `Subject: ${mail.subject}`, "Content-Type: text/plain; charset=\"UTF-8\"", "", mail.text].join("\r\n");
  return Buffer.from(message, "utf8").toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** Sends through the connected Gmail account, falling back to the given SMTP mailer if nothing is connected. */
export function createGoogleAwareMailer(ctx: AppContext, smtp: Mailer): Mailer {
  if (!ctx.config.google) return smtp;
  return {
    enabled: true,
    send: async (mail) => {
      const row = await ctx.db.query.googleMailConnections.findFirst({ where: eq(googleMailConnections.id, "default") });
      if (!row) {
        if (smtp.enabled) return smtp.send(mail);
        throw new Error("Google isn't connected yet, and no SMTP fallback is configured");
      }
      const refreshToken = decrypt(row.refreshTokenEnc, ctx.config.dataEncryptionKey);
      const accessToken = await refreshAccessToken(ctx, refreshToken);
      const res = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", {
        method: "POST",
        headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
        body: JSON.stringify({ raw: buildRawMessage(row.email, mail) }),
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) throw new Error(`Gmail send failed (${res.status})`);
    },
  };
}
