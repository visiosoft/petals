import { and, count, desc, eq, gte, inArray, lt, sql } from "drizzle-orm";
import type { AppContext } from "../../context";
import { bookingServices, bookings, customerFavourites, jobAssignments, jobOffers, partnerProfiles, services, users, zones, type Booking, type PartnerProfile } from "../../db/schema";
import { AppError } from "../../lib/errors";
import { distanceKm, etaMinutes } from "../../lib/geo";
import { cancelJob, enqueue } from "../../lib/queue";
import { addMinutes, localDayOffset, localDayStart, localParts } from "../../lib/time";
import { busyPartnerIds, eligibleForAll, worksAt, type Availability } from "../catalog/availability.service";
import { activePartnerIds, getBooking, logEvent, transition, broadcastBooking, shortName } from "../bookings/booking.state";
import { notify } from "../notifications/notify";
import { getSetting } from "../settings/settings.service";

export interface Candidate {
  partnerId: string;
  name: string | null;
  tier: string;
  jobsDone: number;
  rating: number | null;
  /** null when the partner's location isn't known yet. */
  distanceKm: number | null;
  etaMin: number | null;
  score: number;
  skills: string[];
  online: boolean;
  favourite: boolean;
  jobsThatDay: number;
  declined: boolean;
}

/** Ranks partners who could do this booking (design: distance 40 · rating 30 · availability 20 · favourite 10). */
export async function rankCandidates(ctx: AppContext, b: Booking, opts: { includeDeclined?: boolean } = {}): Promise<Candidate[]> {
  const [cfg, service] = await Promise.all([getSetting(ctx, "dispatch"), ctx.db.query.services.findFirst({ where: eq(services.id, b.serviceId) })]);
  if (!service) return [];
  const date = localParts(b.startAt).date;
  const extraIds = (await ctx.db.select({ id: bookingServices.serviceId }).from(bookingServices).where(eq(bookingServices.bookingId, b.id))).map((r) => r.id);
  const pool = (await eligibleForAll(ctx, service.slug, extraIds, date)).filter((p) => worksAt(p, b.startAt, b.durationMin, b.zoneId));
  if (!pool.length) return [];
  const busy = await busyPartnerIds(ctx, pool.map((p) => p.userId), b.startAt, b.endAt, 30, b.id);
  const already = new Set(await activePartnerIds(ctx, b.id));
  const offered = await ctx.db.select().from(jobOffers).where(eq(jobOffers.bookingId, b.id));
  const turnedDown = new Set(offered.filter((o) => o.status === "declined" || o.status === "expired").map((o) => o.partnerId));
  const favourites = new Set(
    (await ctx.db.select({ p: customerFavourites.partnerId }).from(customerFavourites).where(eq(customerFavourites.customerId, b.customerId))).map((r) => r.p),
  );
  if (b.preferredPartnerId) favourites.add(b.preferredPartnerId);

  const dayStart = localDayStart(b.startAt);
  const perDay = await ctx.db
    .select({ partnerId: jobAssignments.partnerId, n: count() })
    .from(jobAssignments)
    .innerJoin(bookings, eq(bookings.id, jobAssignments.bookingId))
    .where(and(inArray(jobAssignments.partnerId, pool.map((p) => p.userId)), eq(jobAssignments.active, true), gte(bookings.startAt, dayStart), lt(bookings.startAt, localDayOffset(b.startAt, 1))))
    .groupBy(jobAssignments.partnerId);
  const names = await ctx.db.select({ id: users.id, name: users.name }).from(users).where(inArray(users.id, pool.map((p) => p.userId)));

  const soon = b.startAt.getTime() - ctx.now().getTime() < 3 * 3600_000;
  const w = cfg.weights;
  const totalW = w.distance + w.rating + w.availability + w.favourite || 1;
  const out: Candidate[] = [];
  for (const p of pool) {
    if (busy.has(p.userId) || already.has(p.userId)) continue;
    const declined = turnedDown.has(p.userId);
    if (declined && !opts.includeDeclined) continue;
    // Jobs starting soon: where the partner is now. Later: their home base.
    const from = soon && p.online && p.lastLat != null ? { lat: p.lastLat, lng: p.lastLng! } : p.homeLat != null ? { lat: p.homeLat, lng: p.homeLng! } : p.lastLat != null ? { lat: p.lastLat, lng: p.lastLng! } : null;
    const d = from ? distanceKm(from, b) : cfg.maxKm;
    const maxKm = Math.min(cfg.maxKm, (p.availability as Availability).maxKm ?? cfg.maxKm);
    // No known location (e.g. signed up at the office): their chosen areas already limit them.
    if (from && d > maxKm) continue;
    const jobsThatDay = perDay.find((r) => r.partnerId === p.userId)?.n ?? 0;
    const maxJobs = (p.availability as Availability).maxJobsPerDay ?? 3;
    if (jobsThatDay >= maxJobs) continue;
    const rating = p.ratingCount ? p.ratingSum / p.ratingCount : null;
    const sDist = Math.max(0, 1 - d / cfg.maxKm);
    const sRating = rating == null ? 0.6 : Math.min(1, Math.max(0, (rating - 3) / 2));
    const sAvail = 1 - jobsThatDay / Math.max(1, maxJobs);
    const sFav = favourites.has(p.userId) ? 1 : 0;
    const score = Math.round(((w.distance * sDist + w.rating * sRating + w.availability * sAvail + w.favourite * sFav) / totalW) * 100);
    out.push({
      partnerId: p.userId,
      name: names.find((n) => n.id === p.userId)?.name ?? null,
      tier: p.tier,
      jobsDone: p.jobsDone,
      rating: rating == null ? null : Math.round(rating * 10) / 10,
      distanceKm: from ? Math.round(d * 10) / 10 : null,
      etaMin: from ? etaMinutes(d) : null,
      score,
      skills: p.skills,
      online: p.online,
      favourite: sFav === 1,
      jobsThatDay,
      declined,
    });
  }
  return out.sort((a, b2) => Number(a.declined) - Number(b2.declined) || b2.score - a.score);
}

async function openSlots(ctx: AppContext, b: Booking) {
  const taken = await ctx.db
    .select({ slot: jobAssignments.slot })
    .from(jobAssignments)
    .where(and(eq(jobAssignments.bookingId, b.id), eq(jobAssignments.active, true)));
  const takenSet = new Set(taken.map((t) => t.slot));
  return Array.from({ length: b.cleaners }, (_, i) => i + 1).filter((s) => !takenSet.has(s));
}

/**
 * Sends the next offer for each unfilled slot. Runs when a booking is
 * confirmed (24 h before by default), and again after each decline/expiry.
 */
export async function runDispatch(ctx: AppContext, bookingId: string) {
  const b = await getBooking(ctx, bookingId);
  if (!["confirmed", "rescheduled"].includes(b.status)) return;
  const cfg = await getSetting(ctx, "dispatch");
  if (!cfg.autoAssign) {
    ctx.bus.emit("admin", "alert", { type: "unassigned", bookingId: b.id, ref: b.ref, reason: "auto_assign_off" });
    return;
  }
  const slots = await openSlots(ctx, b);
  if (!slots.length) return;
  const pending = await ctx.db.select().from(jobOffers).where(and(eq(jobOffers.bookingId, b.id), eq(jobOffers.status, "pending")));
  const [{ n: answered } = { n: 0 }] = await ctx.db
    .select({ n: count() })
    .from(jobOffers)
    .where(and(eq(jobOffers.bookingId, b.id), inArray(jobOffers.status, ["declined", "expired"])));

  const candidates = await rankCandidates(ctx, b);
  const pendingPartners = new Set(pending.map((o) => o.partnerId));
  let pool = candidates.filter((c) => !pendingPartners.has(c.partnerId));

  for (const slot of slots) {
    if (pending.some((o) => o.slot === slot)) continue;
    if (answered >= cfg.maxOffers || !pool.length) {
      await markUnassigned(ctx, b, answered >= cfg.maxOffers ? "max_offers" : "no_candidates");
      continue;
    }
    const best = pool.shift()!;
    await sendOffer(ctx, b, slot, best, cfg.offerTimeoutSeconds);
  }
}

async function markUnassigned(ctx: AppContext, b: Booking, reason: string) {
  const recent = await ctx.db.query.bookingEvents.findFirst({
    where: (e, { and: a, eq: q }) => a(q(e.bookingId, b.id), q(e.type, "unassigned")),
    orderBy: (e, { desc: d }) => d(e.at),
  });
  if (recent && ctx.now().getTime() - recent.at.getTime() < 30 * 60_000) return;
  await logEvent(ctx, b.id, "unassigned", { role: "system" }, { message: reason === "max_offers" ? "Nobody accepted after the maximum offers" : "No available partner nearby", meta: { reason } });
  ctx.bus.emit("admin", "alert", { type: "unassigned", bookingId: b.id, ref: b.ref, reason });
}

async function sendOffer(ctx: AppContext, b: Booking, slot: number, c: Candidate, timeoutSeconds: number) {
  const expiresAt = addMinutes(ctx.now(), timeoutSeconds / 60);
  const [offer] = await ctx.db
    .insert(jobOffers)
    .values({ bookingId: b.id, slot, partnerId: c.partnerId, score: c.score, distanceKm: c.distanceKm, payoutFils: b.partnerPayFils, expiresAt, sentAt: ctx.now() })
    .returning();
  await ctx.db.update(partnerProfiles).set({ offersReceived: sql`${partnerProfiles.offersReceived} + 1` }).where(eq(partnerProfiles.userId, c.partnerId));
  await enqueue(ctx, "offer.expire", { offerId: offer!.id }, { runAt: expiresAt, dedupeKey: `offer:${offer!.id}` });

  const partner = await ctx.db.query.partnerProfiles.findFirst({ where: eq(partnerProfiles.userId, c.partnerId) });
  const view = await offerView(ctx, offer!);
  ctx.bus.emit(`user:${c.partnerId}`, "offer.new", view);
  await notify(ctx, c.partnerId, "new_offer", { payout: { usd: b.partnerPayFils }, service: view.serviceEn, area: view.area, when: b.startAt }, { offerId: offer!.id, bookingId: b.id });
  if ((partner?.availability as Availability | undefined)?.autoAccept) await acceptOffer(ctx, c.partnerId, offer!.id);
  return offer!;
}

export async function offerView(ctx: AppContext, offer: typeof jobOffers.$inferSelect) {
  const b = await getBooking(ctx, offer.bookingId);
  const service = await ctx.db.query.services.findFirst({ where: eq(services.id, b.serviceId) });
  const zone = b.zoneId ? await ctx.db.query.zones.findFirst({ where: eq(zones.id, b.zoneId) }) : null;
  const addr = b.addressSnapshot as { area?: string };
  return {
    id: offer.id,
    bookingId: b.id,
    ref: b.ref,
    status: offer.status,
    payoutFils: offer.payoutFils,
    serviceEn: service?.nameEn ?? "",
    serviceEs: service?.nameEs ?? "",
    area: zone?.nameEn ?? addr.area ?? "",
    startAt: b.startAt,
    durationMin: b.durationMin,
    cleaners: b.cleaners,
    units: b.units,
    propertyType: b.propertyType,
    bedrooms: b.bedrooms,
    bringSupplies: b.bringSupplies,
    addons: ((b.price as { addons?: { nameEn: string; nameEs: string }[] }).addons ?? []).map((a) => ({ nameEn: a.nameEn, nameEs: a.nameEs })),
    notes: b.notes,
    distanceKm: offer.distanceKm,
    etaMin: offer.distanceKm != null ? etaMinutes(offer.distanceKm) : null,
    expiresAt: offer.expiresAt,
  };
}

/** Partner accepts. First to accept wins; the slot index stops double assignment. */
export async function acceptOffer(ctx: AppContext, partnerId: string, offerId: string) {
  const offer = await ctx.db.query.jobOffers.findFirst({ where: eq(jobOffers.id, offerId) });
  if (!offer || offer.partnerId !== partnerId) throw new AppError(404, "not_found", "Offer not found");
  if (offer.status !== "pending") throw new AppError(409, "offer_gone", offer.status === "withdrawn" ? "Someone else took this job" : "This offer is no longer open");
  if (offer.expiresAt < ctx.now()) throw new AppError(409, "offer_gone", "This offer has expired");

  const claimed = await ctx.db
    .update(jobOffers)
    .set({ status: "accepted", respondedAt: ctx.now() })
    .where(and(eq(jobOffers.id, offerId), eq(jobOffers.status, "pending")))
    .returning();
  if (!claimed.length) throw new AppError(409, "offer_gone", "This offer is no longer open");
  await cancelJob(ctx, `offer:${offerId}`);
  await ctx.db.update(partnerProfiles).set({ offersAccepted: sql`${partnerProfiles.offersAccepted} + 1` }).where(eq(partnerProfiles.userId, partnerId));

  try {
    await assignPartner(ctx, offer.bookingId, partnerId, { slot: offer.slot, by: "offer", score: offer.score ?? undefined });
  } catch (err) {
    await ctx.db.update(jobOffers).set({ status: "withdrawn" }).where(eq(jobOffers.id, offerId));
    throw err;
  }
  // Other partners who got the same slot in a broadcast lose it.
  const others = await ctx.db
    .update(jobOffers)
    .set({ status: "withdrawn", respondedAt: ctx.now() })
    .where(and(eq(jobOffers.bookingId, offer.bookingId), eq(jobOffers.slot, offer.slot), eq(jobOffers.status, "pending")))
    .returning();
  for (const o of others) ctx.bus.emit(`user:${o.partnerId}`, "offer.withdrawn", { offerId: o.id });
  return getBooking(ctx, offer.bookingId);
}

export async function declineOffer(ctx: AppContext, partnerId: string, offerId: string) {
  const [offer] = await ctx.db
    .update(jobOffers)
    .set({ status: "declined", respondedAt: ctx.now() })
    .where(and(eq(jobOffers.id, offerId), eq(jobOffers.partnerId, partnerId), eq(jobOffers.status, "pending")))
    .returning();
  if (!offer) throw new AppError(409, "offer_gone", "This offer is no longer open");
  await cancelJob(ctx, `offer:${offerId}`);
  await runDispatch(ctx, offer.bookingId);
}

export async function expireOfferJob(ctx: AppContext, payload: Record<string, unknown>) {
  const [offer] = await ctx.db
    .update(jobOffers)
    .set({ status: "expired", respondedAt: ctx.now() })
    .where(and(eq(jobOffers.id, payload.offerId as string), eq(jobOffers.status, "pending")))
    .returning();
  if (!offer) return;
  ctx.bus.emit(`user:${offer.partnerId}`, "offer.expired", { offerId: offer.id });
  await runDispatch(ctx, offer.bookingId);
}

/** Puts a partner on a booking (offer accepted, or ops assigning by hand). */
export async function assignPartner(ctx: AppContext, bookingId: string, partnerId: string, opts: { slot?: number; by: "offer" | "admin" | "auto"; adminId?: string; score?: number }) {
  const b = await getBooking(ctx, bookingId);
  if (!["confirmed", "rescheduled", "partner_assigned"].includes(b.status)) throw new AppError(409, "cannot_assign", "This booking can't be assigned now");
  const partner = await ctx.db.query.partnerProfiles.findFirst({ where: eq(partnerProfiles.userId, partnerId) });
  if (!partner || partner.applicationStatus !== "approved") throw new AppError(400, "partner_not_approved", "This partner isn't approved");
  const current = await activePartnerIds(ctx, b.id);
  if (current.includes(partnerId)) throw new AppError(409, "already_assigned", "Already on this job");
  const slots = await openSlots(ctx, b);
  const slot = opts.slot ?? slots[0];
  if (slot == null) throw new AppError(409, "fully_assigned", "All cleaner slots are filled — remove someone first");

  try {
    await ctx.db.insert(jobAssignments).values({
      bookingId: b.id,
      slot,
      partnerId,
      assignedBy: opts.by,
      assignedById: opts.adminId,
      score: opts.score,
      payoutFils: b.partnerPayFils,
      createdAt: ctx.now(),
    });
  } catch {
    throw new AppError(409, "offer_gone", "Someone else just took this job");
  }
  // Pending offers for this slot go away.
  await ctx.db
    .update(jobOffers)
    .set({ status: "withdrawn", respondedAt: ctx.now() })
    .where(and(eq(jobOffers.bookingId, b.id), eq(jobOffers.slot, slot), eq(jobOffers.status, "pending")));

  const service = await ctx.db.query.services.findFirst({ where: eq(services.id, b.serviceId) });
  await logEvent(ctx, b.id, "assigned", opts.adminId ? { id: opts.adminId, role: "admin" } : { role: "system" }, {
    message: `${shortName((await ctx.db.query.users.findFirst({ where: eq(users.id, partnerId) }))?.name)} assigned (${opts.by})`,
    meta: { partnerId, slot, score: opts.score },
  });
  await notify(ctx, partnerId, "job_assigned", { service: service?.nameEn ?? "", area: (b.addressSnapshot as { area?: string }).area ?? "", when: b.startAt, payout: { usd: b.partnerPayFils } }, { bookingId: b.id });
  ctx.bus.emit(`user:${partnerId}`, "job.assigned", { bookingId: b.id });

  const remaining = await openSlots(ctx, b);
  if (!remaining.length && b.status !== "partner_assigned") {
    await transition(ctx, b.id, "partner_assigned", opts.adminId ? { id: opts.adminId, role: "admin" } : { role: "system" });
  } else {
    broadcastBooking(ctx, b);
    if (remaining.length) await runDispatch(ctx, b.id);
  }
}

/** Ops removes a partner, or a partner drops out. The booking goes back to dispatch. */
export async function unassignPartner(ctx: AppContext, bookingId: string, partnerId: string, actor: { id: string; role: "admin" | "partner" }, reason: string) {
  const b = await getBooking(ctx, bookingId);
  if (!["partner_assigned", "confirmed", "rescheduled"].includes(b.status)) throw new AppError(409, "cannot_unassign", "Too late to change the partner — the job has started");
  const [a] = await ctx.db
    .update(jobAssignments)
    .set({ active: false })
    .where(and(eq(jobAssignments.bookingId, bookingId), eq(jobAssignments.partnerId, partnerId), eq(jobAssignments.active, true)))
    .returning();
  if (!a) throw new AppError(404, "not_found", "Not assigned");
  await logEvent(ctx, bookingId, "unassigned_partner", actor, { message: reason, meta: { partnerId } });
  const name = shortName((await ctx.db.query.users.findFirst({ where: eq(users.id, partnerId) }))?.name);
  if (actor.role === "partner") {
    await notify(ctx, b.customerId, "partner_dropped", { partner: name, when: b.startAt }, { bookingId });
  } else {
    await notify(ctx, partnerId, "job_unassigned", { ref: b.ref, when: b.startAt }, { bookingId });
    ctx.bus.emit(`user:${partnerId}`, "job.removed", { bookingId });
  }
  if (b.status === "partner_assigned") await transition(ctx, bookingId, "confirmed", actor.role === "admin" ? { id: actor.id, role: "admin" } : { role: "system" }, { message: "Looking for a new partner" });
  else await runDispatch(ctx, bookingId);
}

/** Ops: offer to every suitable partner at once — first to accept gets it. */
export async function broadcastOffer(ctx: AppContext, bookingId: string, adminId: string) {
  const b = await getBooking(ctx, bookingId);
  if (!["confirmed", "rescheduled"].includes(b.status)) throw new AppError(409, "cannot_assign", "Nothing to assign");
  const cfg = await getSetting(ctx, "dispatch");
  const slots = await openSlots(ctx, b);
  const candidates = (await rankCandidates(ctx, b, { includeDeclined: true })).slice(0, 20);
  for (const slot of slots) for (const c of candidates) await sendOffer(ctx, b, slot, c, Math.max(cfg.offerTimeoutSeconds, 120));
  await logEvent(ctx, b.id, "broadcast", { id: adminId, role: "admin" }, { message: `Offered to ${candidates.length} partners` });
  return candidates.length;
}

export async function pendingOffersFor(ctx: AppContext, partnerId: string) {
  const rows = await ctx.db
    .select()
    .from(jobOffers)
    .where(and(eq(jobOffers.partnerId, partnerId), eq(jobOffers.status, "pending"), gte(jobOffers.expiresAt, ctx.now())))
    .orderBy(desc(jobOffers.sentAt));
  return Promise.all(rows.map((o) => offerView(ctx, o)));
}

export function partnerAvailability(p: PartnerProfile) {
  return p.availability as Availability;
}
