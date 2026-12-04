import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { and, asc, eq } from "drizzle-orm";
import type { AppContext } from "../context";
import { addons, messages, sosEvents } from "../db/schema";
import { localDayOffset, localDayStart, fromLocal } from "../lib/time";
import { requireAuth } from "../modules/auth/middleware";
import { bookingDetail } from "../modules/bookings/booking.service";
import { getBooking } from "../modules/bookings/booking.state";
import { acceptOffer, declineOffer, pendingOffersFor } from "../modules/dispatch/dispatch.service";
import {
  addPhoto,
  checkIn,
  completeJob,
  completionGaps,
  dropJob,
  ingestLocation,
  partnerJobs,
  reportRunningLate,
  requestExtraCharge,
  setChecklistItem,
  startTrip,
} from "../modules/jobs/job.service";
import {
  addDocument,
  addTimeOff,
  closeSos,
  DOCUMENT_TYPES,
  earningsSummary,
  listTimeOff,
  partnerMe,
  partnerPayouts,
  QUIZ,
  raiseSos,
  recentRatings,
  removeTimeOff,
  setAvailability,
  setBankAccount,
  setOnline,
  submitApplication,
  submitQuiz,
  updatePartnerProfile,
} from "../modules/partners/partner.service";
import { createIssue, issueDetail, getIssue, listIssues } from "../modules/support/issue.service";
import { getCatalog } from "../modules/catalog/catalog.service";

const point = z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) });

export function partnerRoutes(ctx: AppContext): Router {
  const r = Router();
  const auth = requireAuth(ctx, ["partner"]);
  const me = (req: { auth?: { sub: string } }) => req.auth!.sub;

  // ── Sign-up and profile ──
  r.get("/v1/partner/me", auth, async (req, res) => res.json(await partnerMe(ctx, me(req))));
  r.patch("/v1/partner/me", auth, async (req, res) => {
    const input = z
      .object({
        fullName: z.string().trim().min(2).max(120),
        dateOfBirth: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        nationality: z.string().trim().max(60),
        languages: z.array(z.string().max(30)).max(10),
        homeArea: z.string().trim().max(100),
        homeLat: z.number(),
        homeLng: z.number(),
        skills: z.array(z.string().max(40)).max(20),
        zoneIds: z.array(z.string().uuid()).max(30),
        hasTransport: z.boolean(),
        emergencyContact: z.string().max(40),
      })
      .partial()
      .parse(req.body);
    res.json(await updatePartnerProfile(ctx, me(req), input));
  });
  r.post("/v1/partner/documents", auth, async (req, res) => {
    const input = z.object({ type: z.enum(DOCUMENT_TYPES), fileKey: z.string(), expiresOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional() }).parse(req.body);
    res.status(201).json(await addDocument(ctx, me(req), input));
  });
  r.put("/v1/partner/bank", auth, async (req, res) => {
    const input = z.object({ holderName: z.string().trim().min(2).max(120), routingNumber: z.string().trim().min(9).max(15), accountNumber: z.string().trim().min(4).max(25) }).parse(req.body);
    res.json(await setBankAccount(ctx, me(req), input));
  });
  r.get("/v1/partner/quiz", auth, (_req, res) => {
    res.json(QUIZ.map((q) => ({ q: q.q, options: q.options })));
  });
  r.post("/v1/partner/quiz", auth, async (req, res) => {
    const { answers } = z.object({ answers: z.array(z.number().int().min(0)).length(QUIZ.length) }).parse(req.body);
    res.json(await submitQuiz(ctx, me(req), answers));
  });
  r.post("/v1/partner/submit", auth, async (req, res) => res.json(await submitApplication(ctx, me(req))));

  // ── Working ──
  r.post("/v1/partner/online", auth, async (req, res) => {
    const input = z.object({ online: z.boolean(), lat: z.number().optional(), lng: z.number().optional() }).parse(req.body);
    res.json(await setOnline(ctx, me(req), input.online, input.lat != null && input.lng != null ? { lat: input.lat, lng: input.lng } : undefined));
  });
  r.post("/v1/partner/location", auth, async (req, res) => {
    const input = point.extend({ accuracyM: z.number().optional(), speed: z.number().optional(), heading: z.number().optional(), at: z.coerce.date().optional() }).parse(req.body);
    await ingestLocation(ctx, me(req), input);
    res.status(204).end();
  });
  r.put("/v1/partner/availability", auth, async (req, res) => {
    const input = z
      .object({
        days: z.array(z.number().int().min(0).max(6)).max(7),
        from: z.string().regex(/^\d\d:\d\d$/),
        to: z.string().regex(/^\d\d:\d\d$/),
        maxJobsPerDay: z.number().int().min(1).max(8),
        maxKm: z.number().min(1).max(50),
        breakMin: z.number().int().min(0).max(120),
        autoAccept: z.boolean(),
      })
      .parse(req.body);
    res.json(await setAvailability(ctx, me(req), input));
  });
  r.get("/v1/partner/time-off", auth, async (req, res) => res.json(await listTimeOff(ctx, me(req))));
  r.post("/v1/partner/time-off", auth, async (req, res) => {
    const input = z.object({ fromDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), toDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), note: z.string().max(200).optional() }).parse(req.body);
    res.status(201).json(await addTimeOff(ctx, me(req), input));
  });
  r.delete("/v1/partner/time-off/:id", auth, async (req, res) => {
    await removeTimeOff(ctx, me(req), req.params.id);
    res.status(204).end();
  });

  // ── Offers ──
  r.get("/v1/partner/offers", auth, async (req, res) => res.json(await pendingOffersFor(ctx, me(req))));
  r.post("/v1/partner/offers/:id/accept", auth, async (req, res) => {
    const b = await acceptOffer(ctx, me(req), req.params.id);
    res.json(await bookingDetail(ctx, b, { role: "partner", id: me(req) }));
  });
  r.post("/v1/partner/offers/:id/decline", auth, async (req, res) => {
    await declineOffer(ctx, me(req), req.params.id);
    res.status(204).end();
  });

  // ── Jobs ──
  r.get("/v1/partner/jobs", auth, async (req, res) => {
    const q = z.object({ from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(), days: z.coerce.number().int().min(1).max(31).default(7) }).parse(req.query);
    const from = q.from ? fromLocal(q.from) : localDayStart(ctx.now());
    res.json(await partnerJobs(ctx, me(req), from, localDayOffset(from, q.days)));
  });
  r.get("/v1/partner/jobs/:id", auth, async (req, res) => {
    const b = await getBooking(ctx, req.params.id);
    const detail = await bookingDetail(ctx, b, { role: "partner", id: me(req) });
    const catalog = await ctx.db.select().from(addons).where(and(eq(addons.serviceId, b.serviceId), eq(addons.active, true)));
    res.json({ ...detail, gaps: b.status === "in_progress" ? await completionGaps(ctx, b.id) : null, priceList: catalog.map((a) => ({ id: a.id, nameEn: a.nameEn, nameEs: a.nameEs, priceFils: a.priceFils, partnerShareFils: a.partnerShareFils, onSiteOnly: a.onSiteOnly })) });
  });
  /** Runs a job action, then returns the refreshed job so the app can redraw. */
  const job =
    (fn: (req: Request<{ id: string }>) => Promise<unknown>, status = 200) =>
    async (req: Request<{ id: string }>, res: Response) => {
      const out = await fn(req);
      const b = await getBooking(ctx, req.params.id);
      res.status(status).json({ result: out ?? null, job: await bookingDetail(ctx, b, { role: "partner", id: me(req) }) });
    };
  r.post("/v1/partner/jobs/:id/start-trip", auth, job((req) => startTrip(ctx, me(req), req.params.id)));
  r.post("/v1/partner/jobs/:id/late", auth, job((req) => {
    const { minutes, reason } = z.object({ minutes: z.number().int().min(1).max(240), reason: z.string().max(200).optional() }).parse(req.body);
    return reportRunningLate(ctx, me(req), req.params.id, minutes, reason);
  }));
  r.post("/v1/partner/jobs/:id/check-in", auth, job(async (req) => {
    const out = await checkIn(ctx, me(req), req.params.id, point.parse(req.body));
    return { distanceM: out.distanceM, matched: out.matched };
  }));
  r.post("/v1/partner/jobs/:id/photos", auth, job((req) => {
    const input = z.object({ kind: z.enum(["before", "after"]), room: z.string().trim().min(1).max(60), fileKey: z.string(), lat: z.number().optional(), lng: z.number().optional() }).parse(req.body);
    return addPhoto(ctx, me(req), req.params.id, input);
  }, 201));
  r.patch("/v1/partner/jobs/:id/checklist/:itemId", auth, async (req, res) => {
    const input = z.object({ done: z.boolean(), skippedReason: z.string().max(200).nullable().optional() }).parse(req.body);
    await setChecklistItem(ctx, me(req), req.params.id, req.params.itemId, input);
    const b = await getBooking(ctx, req.params.id);
    res.json({ job: await bookingDetail(ctx, b, { role: "partner", id: me(req) }), gaps: await completionGaps(ctx, b.id) });
  });
  r.post("/v1/partner/jobs/:id/complete", auth, job((req) => completeJob(ctx, me(req), req.params.id).then(() => null)));
  r.post("/v1/partner/jobs/:id/extra-charges", auth, job((req) => {
    const input = z.object({ addonId: z.string().uuid(), quantity: z.number().int().min(1).max(20).optional(), note: z.string().max(500).optional(), photoKey: z.string() }).parse(req.body);
    return requestExtraCharge(ctx, me(req), req.params.id, input);
  }, 201));
  r.post("/v1/partner/jobs/:id/drop", auth, async (req, res) => {
    const { reason } = z.object({ reason: z.string().trim().min(3).max(300) }).parse(req.body);
    await dropJob(ctx, me(req), req.params.id, reason);
    res.status(204).end();
  });
  r.get("/v1/partner/jobs/:id/messages", auth, async (req, res) => {
    await bookingDetail(ctx, await getBooking(ctx, req.params.id), { role: "partner", id: me(req) });
    res.json(await ctx.db.select().from(messages).where(eq(messages.bookingId, req.params.id)).orderBy(asc(messages.createdAt)));
  });
  r.post("/v1/partner/jobs/:id/messages", auth, async (req, res) => {
    const b = await getBooking(ctx, req.params.id);
    await bookingDetail(ctx, b, { role: "partner", id: me(req) });
    const { body } = z.object({ body: z.string().trim().min(1).max(2000) }).parse(req.body);
    const [m] = await ctx.db.insert(messages).values({ bookingId: b.id, senderId: me(req), senderRole: "partner", body, createdAt: ctx.now() }).returning();
    ctx.bus.emit(`booking:${b.id}`, "message", m);
    ctx.bus.emit(`user:${b.customerId}`, "message", m);
    res.status(201).json(m);
  });

  // ── Money and performance ──
  r.get("/v1/partner/earnings", auth, async (req, res) => {
    const period = z.enum(["today", "week", "month"]).default("week").parse(req.query.period);
    res.json(await earningsSummary(ctx, me(req), period));
  });
  r.get("/v1/partner/payouts", auth, async (req, res) => res.json(await partnerPayouts(ctx, me(req))));
  r.get("/v1/partner/ratings", auth, async (req, res) => res.json(await recentRatings(ctx, me(req))));

  // ── Safety and incidents ──
  r.post("/v1/partner/sos", auth, async (req, res) => {
    const input = z.object({ bookingId: z.string().uuid().nullable().optional(), lat: z.number().optional(), lng: z.number().optional() }).parse(req.body ?? {});
    res.status(201).json(await raiseSos(ctx, me(req), input));
  });
  r.post("/v1/partner/sos/:id/cancel", auth, async (req, res) => res.json(await closeSos(ctx, req.params.id, { id: me(req), role: "partner" })));
  r.get("/v1/partner/sos/active", auth, async (req, res) => {
    res.json((await ctx.db.query.sosEvents.findFirst({ where: and(eq(sosEvents.partnerId, me(req)), eq(sosEvents.status, "active")) })) ?? null);
  });
  r.post("/v1/partner/incidents", auth, async (req, res) => {
    const input = z
      .object({ bookingId: z.string().uuid().nullable().optional(), type: z.enum(["incident", "payout", "other"]).default("incident"), description: z.string().trim().min(5).max(2000), photoKeys: z.array(z.string()).max(6).optional() })
      .parse(req.body);
    const issue = await createIssue(ctx, { id: me(req), role: "partner" }, input);
    res.status(201).json(await issueDetail(ctx, issue, { id: me(req), role: "partner" }));
  });
  r.get("/v1/partner/incidents", auth, async (req, res) => res.json(await listIssues(ctx, { partnerId: me(req) })));
  r.get("/v1/partner/incidents/:id", auth, async (req, res) => res.json(await issueDetail(ctx, await getIssue(ctx, req.params.id), { id: me(req), role: "partner" })));

  // Catalog (skills to pick from) and areas for the sign-up screens.
  r.get("/v1/partner/catalog", auth, async (_req, res) => {
    const c = await getCatalog(ctx);
    res.json({ services: c.services.map((s) => ({ slug: s.slug, nameEn: s.nameEn, nameEs: s.nameEs, category: s.category })), zones: c.zones });
  });

  return r;
}
