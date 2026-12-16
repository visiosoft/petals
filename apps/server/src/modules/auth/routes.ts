import { Router, type CookieOptions, type Request, type Response } from "express";
import { admin2faSchema, adminForgotPasswordSchema, adminLoginSchema, adminResetPasswordSchema, otpRequestSchema, otpVerifySchema, refreshSchema } from "@petals/shared";
import type { AppContext } from "../../context";
import { AppError } from "../../lib/errors";
import { adminPasswordStep, adminTotpStep, completePasswordReset, requestPasswordReset } from "./admin.service";
import { requestOtp, verifyOtp } from "./otp.service";
import { issueSession, revokeRefreshToken, rotateRefreshToken } from "./session.service";
import { approveReviewPartner, ensurePartnerProfile } from "../partners/partner.service";
import { ensureReferralCode, myBusinesses } from "../customers/customer.service";

/** The admin web keeps its refresh token in this httpOnly cookie, never in JavaScript. */
export const ADMIN_REFRESH_COOKIE = "petals_admin_rt";

export function cookieOptions(ctx: AppContext): CookieOptions {
  return {
    httpOnly: true,
    secure: ctx.config.isProd,
    sameSite: "strict",
    path: "/v1/auth",
    maxAge: ctx.config.tokens.adminRefreshTtlHours * 3600_000,
  };
}

export const clientInfo = (req: Request) => ({ ip: req.ip, userAgent: req.get("user-agent") });

export function authRoutes(ctx: AppContext): Router {
  const r = Router();

  // ── Customer + partner: phone + SMS code ─────────────────────────────────
  r.post("/v1/auth/otp/request", async (req, res) => {
    const input = otpRequestSchema.parse(req.body);
    res.json(await requestOtp(ctx, { ...input, ip: req.ip }));
  });

  r.post("/v1/auth/otp/verify", async (req, res) => {
    const input = otpVerifySchema.parse(req.body);
    const { user, isNew } = await verifyOtp(ctx, input);
    if (user.role === "partner") {
      await ensurePartnerProfile(ctx, user.id);
      if (ctx.config.review?.phone === user.phone) {
        await approveReviewPartner(ctx, user.id);
        user.name = "Store Reviewer";
        user.status = "active";
      }
    } else {
      await ensureReferralCode(ctx, user.id);
      await myBusinesses(ctx, user.id); // accepts business invites sent to this phone
    }
    const session = await issueSession(ctx, user, clientInfo(req));
    res.json({ user: { ...session.user, isNew }, tokens: session.tokens });
  });

  // ── Refresh + sign out (mobile: token in body · admin web: cookie) ───────
  r.post("/v1/auth/refresh", async (req, res) => {
    const { refreshToken: fromBody } = refreshSchema.parse(req.body ?? {});
    const fromCookie = req.cookies?.[ADMIN_REFRESH_COOKIE] as string | undefined;
    const presented = fromBody ?? fromCookie;
    if (!presented) throw new AppError(401, "invalid_refresh_token", "Sign in again");

    try {
      const session = await rotateRefreshToken(ctx, presented, clientInfo(req));
      if (fromBody) {
        res.json({ user: session.user, tokens: session.tokens });
      } else {
        res.cookie(ADMIN_REFRESH_COOKIE, session.tokens.refreshToken, cookieOptions(ctx));
        const { refreshToken: _omit, ...tokens } = session.tokens;
        res.json({ user: session.user, tokens });
      }
    } catch (err) {
      if (!fromBody) res.clearCookie(ADMIN_REFRESH_COOKIE, { path: "/v1/auth" });
      throw err;
    }
  });

  r.post("/v1/auth/logout", async (req: Request, res: Response) => {
    const { refreshToken: fromBody } = refreshSchema.parse(req.body ?? {});
    const presented = fromBody ?? (req.cookies?.[ADMIN_REFRESH_COOKIE] as string | undefined);
    if (presented) await revokeRefreshToken(ctx, presented);
    res.clearCookie(ADMIN_REFRESH_COOKIE, { path: "/v1/auth" });
    res.status(204).end();
  });

  // ── Admin: email + password, then authenticator code ─────────────────────
  r.post("/v1/admin/auth/login", async (req, res) => {
    const input = adminLoginSchema.parse(req.body);
    const result = await adminPasswordStep(ctx, { ...input, ip: req.ip });
    if (result.step === "done") {
      const session = await issueSession(ctx, result.user, clientInfo(req));
      res.cookie(ADMIN_REFRESH_COOKIE, session.tokens.refreshToken, cookieOptions(ctx));
      const { refreshToken: _omit, ...tokens } = session.tokens;
      res.json({ step: "done", user: session.user, tokens });
      return;
    }
    res.json(result);
  });

  r.post("/v1/admin/auth/2fa", async (req, res) => {
    const input = admin2faSchema.parse(req.body);
    const user = await adminTotpStep(ctx, { ...input, ip: req.ip });
    const session = await issueSession(ctx, user, clientInfo(req));
    res.cookie(ADMIN_REFRESH_COOKIE, session.tokens.refreshToken, cookieOptions(ctx));
    const { refreshToken: _omit, ...tokens } = session.tokens;
    res.json({ user: session.user, tokens });
  });

  r.post("/v1/admin/auth/forgot-password", async (req, res) => {
    const { email } = adminForgotPasswordSchema.parse(req.body);
    await requestPasswordReset(ctx, email);
    res.status(204).end();
  });

  r.post("/v1/admin/auth/reset-password", async (req, res) => {
    const input = adminResetPasswordSchema.parse(req.body);
    await completePasswordReset(ctx, input);
    res.status(204).end();
  });

  return r;
}
