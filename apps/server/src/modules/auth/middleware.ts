import type { NextFunction, Request, RequestHandler, Response } from "express";
import { adminCan, type AdminPermission } from "@petals/shared";
import type { AppContext } from "../../context";
import { AppError } from "../../lib/errors";
import { verifyAccessToken, type AccessClaims } from "./session.service";

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      auth?: AccessClaims;
    }
  }
}

// `RequestHandler<any>` keeps each route's own `:params` types intact.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyParams = any;

/** Requires a valid access token. Optionally restricts to some user roles. */
export function requireAuth(ctx: AppContext, roles?: AccessClaims["role"][]): RequestHandler<AnyParams> {
  return async (req: Request, _res: Response, next: NextFunction) => {
    const header = req.headers.authorization;
    if (!header?.startsWith("Bearer ")) throw new AppError(401, "unauthorized", "Sign in required");
    const claims = await verifyAccessToken(ctx, header.slice(7));
    if (roles && !roles.includes(claims.role)) throw new AppError(403, "forbidden", "Not allowed");
    req.auth = claims;
    next();
  };
}

/** Requires an admin with a given permission (ADMIN_PERMISSIONS in @petals/shared). */
export function requirePermission(permission: AdminPermission): RequestHandler<AnyParams> {
  return (req: Request, _res: Response, next: NextFunction) => {
    const role = req.auth?.adminRole;
    if (req.auth?.role !== "admin" || !role || !adminCan(role, permission)) throw new AppError(403, "forbidden", "Not allowed");
    next();
  };
}
