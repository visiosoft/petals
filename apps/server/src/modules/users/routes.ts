import { Router } from "express";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { updateProfileSchema } from "@petals/shared";
import type { AppContext } from "../../context";
import { users } from "../../db/schema";
import { AppError } from "../../lib/errors";
import { requireAuth } from "../auth/middleware";
import { toPublicUser } from "../auth/session.service";
import { deleteAccount, deletionBlockers } from "./deletion.service";

export function userRoutes(ctx: AppContext): Router {
  const r = Router();
  const auth = requireAuth(ctx);

  r.get("/v1/me", auth, async (req, res) => {
    const user = await ctx.db.query.users.findFirst({ where: eq(users.id, req.auth!.sub) });
    if (!user) throw new AppError(401, "unauthorized", "Account not found");
    res.json({ user: toPublicUser(user, req.auth!.adminRole) });
  });

  r.patch("/v1/me", auth, async (req, res) => {
    const input = updateProfileSchema.parse(req.body);
    const [user] = await ctx.db.update(users).set(input).where(eq(users.id, req.auth!.sub)).returning();
    if (!user) throw new AppError(401, "unauthorized", "Account not found");
    res.json({ user: toPublicUser(user, req.auth!.adminRole) });
  });

  // ── Deleting the account (customers and cleaners; staff accounts are managed by admins) ──
  const person = requireAuth(ctx, ["customer", "partner"]);
  const account = (req: { auth?: { sub: string; role: string } }) => ({ id: req.auth!.sub, role: req.auth!.role as "customer" | "partner" });
  r.get("/v1/me/deletion", person, async (req, res) => res.json({ blockers: await deletionBlockers(ctx, account(req)) }));
  r.delete("/v1/me", person, async (req, res) => {
    z.object({ confirm: z.literal(true) }).parse(req.body);
    await deleteAccount(ctx, account(req));
    res.status(204).end();
  });

  return r;
}
