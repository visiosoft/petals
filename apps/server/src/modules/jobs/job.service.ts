import { START_TRIP_WINDOW_MIN, VAT_RATE_BPS, percentOf } from "@petals/shared";
import { and, asc, eq, gte, isNull, lt, sql } from "drizzle-orm";
import type { AppContext } from "../../context";
import {
  addons,
  bookings,
  checklistItems,
  extraCharges,
  jobAssignments,
  jobPhotos,
  locationPings,
  partnerProfiles,
  partnerStrikes,
  services,
  uploads,
  users,
} from "../../db/schema";
import { AppError } from "../../lib/errors";
import { drivingEstimate } from "../../lib/driving";
import { distanceKm } from "../../lib/geo";
import { addMinutes } from "../../lib/time";
import { getBooking, logEvent, transition, broadcastBooking, shortName } from "../bookings/booking.state";
import { notify } from "../notifications/notify";
import { getSetting } from "../settings/settings.service";
import { unassignPartner } from "../dispatch/dispatch.service";
import { startCheckout } from "../money/payment.service";
import { balance, post } from "../money/ledger.service";
import { settleLateExtra } from "../money/settlement";
import { activeJobs } from "./presence";

async function myAssignment(ctx: AppContext, bookingId: string, partnerId: string) {
  const a = await ctx.db.query.jobAssignments.findFirst({
    where: and(eq(jobAssignments.bookingId, bookingId), eq(jobAssignments.partnerId, partnerId), eq(jobAssignments.active, true)),
  });
  if (!a) throw new AppError(403, "forbidden", "This isn't your job");
  return a;
}

const partnerActor = (id: string) => ({ id, role: "partner" as const });

/** "Start trip": live location sharing with the customer starts now. */
export async function startTrip(ctx: AppContext, partnerId: string, bookingId: string) {
  const a = await myAssignment(ctx, bookingId, partnerId);
  const b = await getBooking(ctx, bookingId);
  if (!["partner_assigned", "on_the_way"].includes(b.status)) throw new AppError(409, "invalid_status_change", "This job can't start now");
  if (b.startAt.getTime() - ctx.now().getTime() > START_TRIP_WINDOW_MIN * 60_000) throw new AppError(409, "too_early", `You can start the trip up to ${START_TRIP_WINDOW_MIN / 60} hours before the job`);
  if (!a.startedTripAt) await ctx.db.update(jobAssignments).set({ startedTripAt: ctx.now() }).where(eq(jobAssignments.id, a.id));
  if (b.status === "partner_assigned") await transition(ctx, bookingId, "on_the_way", partnerActor(partnerId));
  return getBooking(ctx, bookingId);
}

export async function reportRunningLate(ctx: AppContext, partnerId: string, bookingId: string, minutes: number, reason?: string) {
  await myAssignment(ctx, bookingId, partnerId);
  const b = await getBooking(ctx, bookingId);
  const eta = addMinutes(b.startAt, minutes);
  await ctx.db.update(bookings).set({ lateMinutes: minutes }).where(eq(bookings.id, bookingId));
  await logEvent(ctx, bookingId, "late", partnerActor(partnerId), { message: `Running ${minutes} min late${reason ? ` · ${reason}` : ""}`, meta: { minutes } });
  const name = shortName((await ctx.db.query.users.findFirst({ where: eq(users.id, partnerId) }))?.name);
  await notify(ctx, b.customerId, "partner_late", { partner: name, minutes, eta }, { bookingId });
  ctx.bus.emit("admin", "alert", { type: "late", bookingId, ref: b.ref, minutes });
  broadcastBooking(ctx, b, { lateMinutes: minutes });
}

/** Check-in: compares the partner's GPS with the address. A mismatch still checks in, but flags it for support. */
export async function checkIn(ctx: AppContext, partnerId: string, bookingId: string, at: { lat: number; lng: number }) {
  const a = await myAssignment(ctx, bookingId, partnerId);
  let b = await getBooking(ctx, bookingId);
  if (a.checkedInAt) return { booking: b, distanceM: a.checkInDistanceM, matched: !a.checkInFlagged };
  if (!["partner_assigned", "on_the_way", "arrived", "in_progress"].includes(b.status)) throw new AppError(409, "invalid_status_change", "Can't check in to this job");
  const cfg = await getSetting(ctx, "booking");
  const meters = Math.round(distanceKm(at, b) * 1000);
  const matched = meters <= cfg.checkInRadiusM;
  await ctx.db
    .update(jobAssignments)
    .set({ checkedInAt: ctx.now(), checkInLat: at.lat, checkInLng: at.lng, checkInDistanceM: meters, checkInFlagged: !matched, startedTripAt: a.startedTripAt ?? ctx.now() })
    .where(eq(jobAssignments.id, a.id));

  const late = Math.floor((ctx.now().getTime() - b.startAt.getTime()) / 60_000);
  const grace = (await getSetting(ctx, "partnerPay")).lateGraceMinutes;
  if (late > grace) await ctx.db.update(partnerProfiles).set({ lateArrivals: sql`${partnerProfiles.lateArrivals} + 1` }).where(eq(partnerProfiles.userId, partnerId));

  if (!matched) ctx.bus.emit("admin", "alert", { type: "check_in_mismatch", bookingId, ref: b.ref, meters });
  if (b.status === "partner_assigned") b = await transition(ctx, bookingId, "on_the_way", partnerActor(partnerId));
  if (b.status === "on_the_way") {
    b = await transition(ctx, bookingId, "arrived", partnerActor(partnerId), { message: matched ? `Location matched within ${feet(meters)} ft` : `Checked in ${feet(meters)} ft from the address`, meta: { meters, matched } });
  }
  return { booking: b, distanceM: meters, matched };
}

/** Before/after photo. The first before-photo starts the job ("In Progress"). */
export async function addPhoto(ctx: AppContext, partnerId: string, bookingId: string, input: { kind: "before" | "after"; room: string; fileKey: string; lat?: number; lng?: number }) {
  await myAssignment(ctx, bookingId, partnerId);
  const upload = await ctx.db.query.uploads.findFirst({ where: eq(uploads.key, input.fileKey) });
  if (!upload || upload.ownerId !== partnerId) throw new AppError(400, "invalid_upload", "Upload the photo first");
  const b = await getBooking(ctx, bookingId);
  if (!["arrived", "in_progress"].includes(b.status)) throw new AppError(409, "check_in_first", "Check in before taking photos");
  if (input.kind === "after" && b.status !== "in_progress") throw new AppError(409, "before_photos_first", "Take the before photos first");
  const [photo] = await ctx.db
    .insert(jobPhotos)
    .values({ bookingId, kind: input.kind, room: input.room, fileKey: input.fileKey, uploadedBy: partnerId, lat: input.lat, lng: input.lng, createdAt: ctx.now() })
    .returning();
  if (input.kind === "before" && b.status === "arrived") await transition(ctx, bookingId, "in_progress", partnerActor(partnerId), { message: "First before-photo taken" });
  else broadcastBooking(ctx, b, { photo: photo!.id });
  return { id: photo!.id, url: ctx.storage.url(photo!.fileKey) };
}

export async function setChecklistItem(ctx: AppContext, partnerId: string, bookingId: string, itemId: string, input: { done: boolean; skippedReason?: string | null }) {
  await myAssignment(ctx, bookingId, partnerId);
  const b = await getBooking(ctx, bookingId);
  if (b.status !== "in_progress") throw new AppError(409, "not_in_progress", "Start the job first");
  const [item] = await ctx.db
    .update(checklistItems)
    .set({ doneAt: input.done ? ctx.now() : null, doneBy: input.done ? partnerId : null, skippedReason: input.done ? null : input.skippedReason ?? null })
    .where(and(eq(checklistItems.id, itemId), eq(checklistItems.bookingId, bookingId)))
    .returning();
  if (!item) throw new AppError(404, "not_found", "Task not found");
  broadcastBooking(ctx, b, { checklistItem: item.id });
  return item;
}

/** What's still missing before the job can be marked complete. */
export async function completionGaps(ctx: AppContext, bookingId: string) {
  const items = await ctx.db.select().from(checklistItems).where(eq(checklistItems.bookingId, bookingId));
  const photos = await ctx.db.select().from(jobPhotos).where(eq(jobPhotos.bookingId, bookingId));
  const openTasks = items.filter((i) => !i.doneAt && !i.skippedReason).map((i) => ({ id: i.id, room: i.room, task: i.task }));
  const beforeRooms = new Set(photos.filter((p) => p.kind === "before").map((p) => p.room));
  const afterRooms = new Set(photos.filter((p) => p.kind === "after").map((p) => p.room));
  const missingAfterPhotos = [...beforeRooms].filter((r) => !afterRooms.has(r));
  if (!afterRooms.size) missingAfterPhotos.push("any room");
  return { openTasks, missingAfterPhotos };
}

export async function completeJob(ctx: AppContext, partnerId: string, bookingId: string) {
  const a = await myAssignment(ctx, bookingId, partnerId);
  const b = await getBooking(ctx, bookingId);
  if (b.status !== "in_progress") throw new AppError(409, "not_in_progress", "This job isn't in progress");
  const gaps = await completionGaps(ctx, bookingId);
  if (gaps.openTasks.length || gaps.missingAfterPhotos.length) {
    throw new AppError(409, "job_incomplete", "Finish the checklist and add after photos first", { details: gaps });
  }
  await ctx.db.update(jobAssignments).set({ completedAt: ctx.now() }).where(eq(jobAssignments.id, a.id));
  const stillWorking = await ctx.db
    .select({ id: jobAssignments.id })
    .from(jobAssignments)
    .where(and(eq(jobAssignments.bookingId, bookingId), eq(jobAssignments.active, true), isNull(jobAssignments.completedAt)));
  if (stillWorking.length) return getBooking(ctx, bookingId);
  return transition(ctx, bookingId, "completed", partnerActor(partnerId));
}

/** Partner can't make it: the job goes back to dispatch, and it counts as a strike if within 24 h. */
export async function dropJob(ctx: AppContext, partnerId: string, bookingId: string, reason: string) {
  const b = await getBooking(ctx, bookingId);
  await unassignPartner(ctx, bookingId, partnerId, { id: partnerId, role: "partner" }, reason);
  if (b.startAt.getTime() - ctx.now().getTime() < 24 * 3600_000) {
    await ctx.db.insert(partnerStrikes).values({ partnerId, bookingId, reason: `Dropped job within 24 h: ${reason}`, createdAt: ctx.now() });
  }
}

/** Distances are stored in metres and written in feet. */
const feet = (meters: number) => Math.round(meters * 3.28084);

// ── Extra charges (technician finds extra work) ──────────────────────────────

export async function requestExtraCharge(ctx: AppContext, partnerId: string, bookingId: string, input: { addonId: string; quantity?: number; note?: string; photoKey: string }) {
  await myAssignment(ctx, bookingId, partnerId);
  const b = await getBooking(ctx, bookingId);
  if (!["arrived", "in_progress"].includes(b.status)) throw new AppError(409, "not_in_progress", "Only during the job");
  const item = await ctx.db.query.addons.findFirst({ where: and(eq(addons.id, input.addonId), eq(addons.serviceId, b.serviceId), eq(addons.active, true)) });
  if (!item) throw new AppError(400, "invalid_addon", "Pick an item from the price list");
  const upload = await ctx.db.query.uploads.findFirst({ where: eq(uploads.key, input.photoKey) });
  if (!upload || upload.ownerId !== partnerId) throw new AppError(400, "photo_required", "A photo is required");
  const qty = Math.max(1, Math.floor(input.quantity ?? 1));
  const amount = item.priceFils * qty;
  const vat = percentOf(amount, VAT_RATE_BPS);
  const [row] = await ctx.db
    .insert(extraCharges)
    .values({
      bookingId,
      addonId: item.id,
      description: qty > 1 ? `${item.nameEn} × ${qty}` : item.nameEn,
      amountFils: amount,
      vatFils: vat,
      partnerShareFils: item.partnerShareFils * qty,
      note: input.note,
      photoKey: input.photoKey,
      requestedBy: partnerId,
      createdAt: ctx.now(),
    })
    .returning();
  const name = shortName((await ctx.db.query.users.findFirst({ where: eq(users.id, partnerId) }))?.name);
  await notify(ctx, b.customerId, "extra_charge_requested", { partner: name, item: row!.description, amount: { usd: amount + vat } }, { bookingId, extraChargeId: row!.id });
  await logEvent(ctx, bookingId, "extra_charge", partnerActor(partnerId), { message: `Requested ${row!.description} · $${((amount + vat) / 100).toFixed(2)}` });
  broadcastBooking(ctx, b, { extraChargeId: row!.id });
  ctx.bus.emit("admin", "alert", { type: "approval", bookingId, ref: b.ref, extraChargeId: row!.id });
  return row!;
}

/** Customer approves (and pays) or declines. Declining is free; the job continues. */
export async function decideExtraCharge(ctx: AppContext, customerId: string, bookingId: string, extraChargeId: string, approve: boolean, returnTo?: string) {
  const b = await getBooking(ctx, bookingId);
  if (b.customerId !== customerId) throw new AppError(403, "forbidden", "Not your booking");
  const ec = await ctx.db.query.extraCharges.findFirst({ where: and(eq(extraCharges.id, extraChargeId), eq(extraCharges.bookingId, bookingId)) });
  if (!ec || ec.status !== "pending") throw new AppError(409, "already_decided", "Already decided");
  await ctx.db.update(extraCharges).set({ status: approve ? "approved" : "declined", decidedAt: ctx.now() }).where(eq(extraCharges.id, ec.id));
  await logEvent(ctx, bookingId, "extra_charge", { id: customerId, role: "customer" }, { message: `${approve ? "Approved" : "Declined"} ${ec.description}` });
  const partners = await ctx.db.select({ id: jobAssignments.partnerId }).from(jobAssignments).where(and(eq(jobAssignments.bookingId, bookingId), eq(jobAssignments.active, true)));
  for (const p of partners) {
    await notify(ctx, p.id, "extra_charge_decided", { decision: approve ? "approved" : "declined", item: ec.description, ref: b.ref }, { bookingId });
    ctx.bus.emit(`user:${p.id}`, "extra_charge.updated", { bookingId, extraChargeId: ec.id, status: approve ? "approved" : "declined" });
  }
  if (!approve) return { status: "declined" as const };

  // Business accounts pay by monthly invoice: the charge goes on the account, not on anyone's wallet or card.
  if (b.paymentMethod === "invoice" && b.businessId) {
    await ctx.db.update(extraCharges).set({ status: "paid", onAccount: true }).where(eq(extraCharges.id, ec.id));
    await settleLateExtra(ctx, bookingId, ec.partnerShareFils);
    for (const p of partners) ctx.bus.emit(`user:${p.id}`, "extra_charge.updated", { bookingId, extraChargeId: ec.id, status: "paid" });
    return { status: "paid" as const };
  }

  const total = ec.amountFils + ec.vatFils;
  // Pay from the wallet when it covers it; otherwise a checkout page.
  if ((await balance(ctx, "customer_wallet", customerId)) >= total) {
    await post(ctx, { account: "customer_wallet", ownerId: customerId, amountFils: -total, kind: "wallet_spend", bookingId, note: `${b.ref} · ${ec.description}` });
    await ctx.db.update(extraCharges).set({ status: "paid" }).where(eq(extraCharges.id, ec.id));
    await ctx.db.update(bookings).set({ paidFils: sql`${bookings.paidFils} + ${total}` }).where(eq(bookings.id, bookingId));
    for (const p of partners) ctx.bus.emit(`user:${p.id}`, "extra_charge.updated", { bookingId, extraChargeId: ec.id, status: "paid" });
    return { status: "paid" as const };
  }
  const p = await startCheckout(ctx, { kind: "extra", booking: b, extraChargeId: ec.id }, { amountFils: total, expiresAt: addMinutes(ctx.now(), 60), returnTo });
  return { status: "approved" as const, checkoutUrl: p.checkoutUrl, paymentId: p.id };
}

// ── Live location ────────────────────────────────────────────────────────────

const lastStored = new Map<string, number>();

/**
 * Partner app sends its position every few seconds while the cleaner is on duty: online, or on a job.
 * Positions sent while off duty are dropped, not stored.
 * Shared with the customer only between "Start trip" and check-in.
 * A sample is stored every ~30 s as dispute evidence and for the admin's route history.
 */
export async function ingestLocation(ctx: AppContext, partnerId: string, p: { lat: number; lng: number; accuracyM?: number; speed?: number; heading?: number; at?: Date }) {
  const now = ctx.now();
  const profile = await ctx.db.query.partnerProfiles.findFirst({ where: eq(partnerProfiles.userId, partnerId), columns: { online: true } });
  const jobs = await activeJobs(ctx, partnerId);
  if (!profile?.online && !jobs.length) return;
  await ctx.db.update(partnerProfiles).set({ lastLat: p.lat, lastLng: p.lng, lastSeenAt: now }).where(eq(partnerProfiles.userId, partnerId));

  const trip = jobs.find((j) => !j.a.checkedInAt);
  const current = trip ?? jobs[0];
  const payload = { partnerId, lat: p.lat, lng: p.lng, heading: p.heading ?? null, at: now };
  if (trip) {
    const drive = await drivingEstimate(ctx, `${partnerId}:${trip.b.id}`, p, trip.b);
    ctx.bus.emit(`booking:${trip.b.id}`, "partner.location", { ...payload, bookingId: trip.b.id, ...drive });
  }
  ctx.bus.emit("admin", "partner.location", { ...payload, bookingId: current?.b.id ?? null });

  const last = lastStored.get(partnerId) ?? 0;
  if (now.getTime() - last >= 25_000) {
    lastStored.set(partnerId, now.getTime());
    await ctx.db.insert(locationPings).values({ partnerId, bookingId: current?.b.id ?? null, lat: p.lat, lng: p.lng, accuracyM: p.accuracyM, speed: p.speed, heading: p.heading, recordedAt: p.at ?? now });
  }
}

/** The partner's jobs between two times (schedule screens). */
export async function partnerJobs(ctx: AppContext, partnerId: string, from: Date, to: Date) {
  const rows = await ctx.db
    .select({ b: bookings, a: jobAssignments, serviceEn: services.nameEn, serviceEs: services.nameEs })
    .from(jobAssignments)
    .innerJoin(bookings, eq(bookings.id, jobAssignments.bookingId))
    .innerJoin(services, eq(services.id, bookings.serviceId))
    .where(and(eq(jobAssignments.partnerId, partnerId), eq(jobAssignments.active, true), gte(bookings.startAt, from), lt(bookings.startAt, to)))
    .orderBy(asc(bookings.startAt));
  return rows.map(({ b, a, serviceEn, serviceEs }) => ({
    id: b.id,
    ref: b.ref,
    status: b.status,
    serviceEn,
    serviceEs,
    startAt: b.startAt,
    endAt: b.endAt,
    durationMin: b.durationMin,
    area: (b.addressSnapshot as { area?: string }).area ?? "",
    propertyType: b.propertyType,
    bedrooms: b.bedrooms,
    cleaners: b.cleaners,
    payoutFils: a.payoutFils,
    startedTripAt: a.startedTripAt,
    checkedInAt: a.checkedInAt,
    completedAt: a.completedAt,
  }));
}
