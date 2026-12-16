import { randomUUID } from "node:crypto";
import { and, eq, isNull } from "drizzle-orm";
import { jwtVerify, SignJWT } from "jose";
import type { AdminRole, AuthTokens, PublicUser } from "@petals/shared";
import type { AppContext } from "../../context";
import { adminCredentials, refreshTokens, users, type User } from "../../db/schema";
import { randomToken, sha256 } from "../../lib/crypto";
import { AppError } from "../../lib/errors";

export interface AccessClaims {
  sub: string;
  role: User["role"];
  adminRole?: AdminRole;
}

const ISSUER = "petals";
/** How long a just-spent refresh token may be sent again (see rotateRefreshToken). */
const REFRESH_RETRY_WINDOW_MS = 10_000;
const key = (ctx: AppContext) => new TextEncoder().encode(ctx.config.jwtAccessSecret);

export async function signAccessToken(ctx: AppContext, claims: AccessClaims): Promise<{ token: string; expiresAt: Date }> {
  const now = ctx.now();
  const expiresAt = new Date(now.getTime() + ctx.config.tokens.accessTtlSeconds * 1000);
  const token = await new SignJWT({ role: claims.role, ...(claims.adminRole && { adminRole: claims.adminRole }) })
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setSubject(claims.sub)
    .setIssuer(ISSUER)
    .setAudience("access")
    .setIssuedAt(Math.floor(now.getTime() / 1000))
    .setExpirationTime(Math.floor(expiresAt.getTime() / 1000))
    .sign(key(ctx));
  return { token, expiresAt };
}

export async function verifyAccessToken(ctx: AppContext, token: string): Promise<AccessClaims> {
  try {
    const { payload } = await jwtVerify(token, key(ctx), {
      issuer: ISSUER,
      audience: "access",
      algorithms: ["HS256"],
      currentDate: ctx.now(),
    });
    return { sub: payload.sub!, role: payload.role as User["role"], adminRole: payload.adminRole as AdminRole | undefined };
  } catch {
    throw new AppError(401, "unauthorized", "Invalid or expired access token");
  }
}

/** Short-lived token proving the admin passed the password step, used for the 2FA step. */
export async function signChallengeToken(ctx: AppContext, userId: string): Promise<string> {
  const now = Math.floor(ctx.now().getTime() / 1000);
  return new SignJWT({})
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(userId)
    .setIssuer(ISSUER)
    .setAudience("admin_2fa")
    .setIssuedAt(now)
    .setExpirationTime(now + 5 * 60)
    .sign(key(ctx));
}

export async function verifyChallengeToken(ctx: AppContext, token: string): Promise<string> {
  try {
    const { payload } = await jwtVerify(token, key(ctx), { issuer: ISSUER, audience: "admin_2fa", algorithms: ["HS256"], currentDate: ctx.now() });
    return payload.sub!;
  } catch {
    throw new AppError(401, "challenge_expired", "Sign in again");
  }
}

export interface IssueOpts {
  userAgent?: string;
  ip?: string;
  familyId?: string;
}

/** Creates an access token + a new refresh token (rotation keeps the same family). */
export async function issueSession(
  ctx: AppContext,
  user: User,
  opts: IssueOpts = {},
): Promise<{ user: PublicUser; tokens: Required<AuthTokens>; refreshTokenId: string }> {
  let adminRole: AdminRole | undefined;
  if (user.role === "admin") {
    const cred = await ctx.db.query.adminCredentials.findFirst({ where: eq(adminCredentials.userId, user.id) });
    adminRole = cred?.adminRole;
  }

  const { token: accessToken, expiresAt } = await signAccessToken(ctx, { sub: user.id, role: user.role, adminRole });
  const refreshToken = randomToken(32);
  const ttlMs =
    user.role === "admin" ? ctx.config.tokens.adminRefreshTtlHours * 3600_000 : ctx.config.tokens.refreshTtlDays * 86_400_000;

  const [row] = await ctx.db
    .insert(refreshTokens)
    .values({
      userId: user.id,
      tokenHash: sha256(refreshToken),
      familyId: opts.familyId ?? randomUUID(),
      expiresAt: new Date(ctx.now().getTime() + ttlMs),
      userAgent: opts.userAgent?.slice(0, 300),
      ip: opts.ip,
    })
    .returning({ id: refreshTokens.id });

  return {
    user: toPublicUser(user, adminRole),
    tokens: { accessToken, accessTokenExpiresAt: expiresAt.toISOString(), refreshToken },
    refreshTokenId: row!.id,
  };
}

/**
 * Exchanges a refresh token for a new pair. A spent token being used again
 * means it was probably stolen: the whole family (that sign-in) is revoked.
 *
 * One exception, so that a page reload or dropped connection doesn't sign people
 * out: the client may never have received the new token. For 10 seconds after a
 * token is spent, it works again as long as its replacement is still unused; that
 * replacement is cancelled. Not for admins.
 */
export async function rotateRefreshToken(ctx: AppContext, presented: string, opts: IssueOpts = {}) {
  const row = await ctx.db.query.refreshTokens.findFirst({ where: eq(refreshTokens.tokenHash, sha256(presented)) });
  if (!row) throw new AppError(401, "invalid_refresh_token", "Sign in again");

  const user = await ctx.db.query.users.findFirst({ where: eq(users.id, row.userId) });

  // The token to cancel in exchange for the new one: normally the presented one, on a retry its replacement.
  let spendId = row.id;
  if (row.revokedAt) {
    const withinWindow = ctx.now().getTime() - row.revokedAt.getTime() <= REFRESH_RETRY_WINDOW_MS;
    const unused =
      withinWindow && row.replacedById && user?.role !== "admin"
        ? await ctx.db.query.refreshTokens.findFirst({ where: and(eq(refreshTokens.id, row.replacedById), isNull(refreshTokens.revokedAt)) })
        : undefined;
    if (!unused) {
      await ctx.db.update(refreshTokens).set({ revokedAt: ctx.now() }).where(and(eq(refreshTokens.familyId, row.familyId), isNull(refreshTokens.revokedAt)));
      ctx.logger.warn({ userId: row.userId, familyId: row.familyId }, "refresh token reuse detected; family revoked");
      throw new AppError(401, "invalid_refresh_token", "Sign in again");
    }
    spendId = unused.id;
  }
  if (row.expiresAt <= ctx.now()) throw new AppError(401, "invalid_refresh_token", "Sign in again");
  if (!user || user.status === "suspended") throw new AppError(403, "account_suspended", "Account is suspended");

  // All or nothing, so another request never sees a spent token without its replacement.
  return ctx.db.transaction(async (tx) => {
    // Revoke only if nobody else spent it in the meantime.
    const spent = await tx
      .update(refreshTokens)
      .set({ revokedAt: ctx.now() })
      .where(and(eq(refreshTokens.id, spendId), isNull(refreshTokens.revokedAt)))
      .returning({ id: refreshTokens.id });
    if (spent.length === 0) throw new AppError(401, "invalid_refresh_token", "Sign in again");

    const session = await issueSession({ ...ctx, db: tx }, user, { ...opts, familyId: row.familyId });
    // The window stays measured from the first use: a retry doesn't move the presented token's revokedAt.
    await tx.update(refreshTokens).set({ replacedById: session.refreshTokenId }).where(eq(refreshTokens.id, row.id));
    return session;
  });
}

export async function revokeRefreshToken(ctx: AppContext, presented: string): Promise<void> {
  const row = await ctx.db.query.refreshTokens.findFirst({ where: eq(refreshTokens.tokenHash, sha256(presented)) });
  if (!row) return;
  await ctx.db.update(refreshTokens).set({ revokedAt: ctx.now() }).where(and(eq(refreshTokens.familyId, row.familyId), isNull(refreshTokens.revokedAt)));
}

export function toPublicUser(user: User, adminRole?: AdminRole): PublicUser {
  return {
    id: user.id,
    role: user.role,
    phone: user.phone,
    email: user.email,
    name: user.name,
    locale: user.locale,
    status: user.status,
    ...(adminRole && { adminRole }),
  };
}
