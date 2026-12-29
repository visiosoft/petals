import { and, eq, inArray } from "drizzle-orm";
import { canTransition, type JobStatus, type StatusActor } from "@petals/shared";
import type { AppContext } from "../../context";
import { includedChecklist } from "../catalog/checklist";
import { bookingEvents, bookings, checklistItems, jobAssignments, jobOffers, services, users, type Booking } from "../../db/schema";
import { AppError } from "../../lib/errors";
import { cancelJob, enqueue } from "../../lib/queue";
import { addMinutes } from "../../lib/time";
import { notify } from "../notifications/notify";
import { getSetting } from "../settings/settings.service";
import { settleBooking } from "../money/settlement";

export interface Actor {
  id?: string | null;
  role: StatusActor;
}

export async function getBooking(ctx: AppContext, id: string): Promise<Booking> {
  const b = await ctx.db.query.bookings.findFirst({ where: eq(bookings.id, id) });
  if (!b) throw new AppError(404, "not_found", "Booking not found");
  return b;
}

export async function logEvent(
  ctx: AppContext,
  bookingId: string,
  type: string,
  actor: Actor | null,
  opts: { message?: string; meta?: unknown; fromStatus?: JobStatus; toStatus?: JobStatus } = {},
) {
  await ctx.db.insert(bookingEvents).values({
    bookingId,
    type,
    actorId: actor?.id ?? null,
    actorRole: actor?.role ?? "system",
    message: opts.message,
    meta: opts.meta ?? null,
    fromStatus: opts.fromStatus,
    toStatus: opts.toStatus,
    at: ctx.now(),
  });
}

/** Tells every screen showing this booking that it changed. */
export function broadcastBooking(ctx: AppContext, b: Pick<Booking, "id" | "ref" | "status" | "customerId">, extra: Record<string, unknown> = {}) {
  const payload = { id: b.id, ref: b.ref, status: b.status, ...extra };
  ctx.bus.emit(`booking:${b.id}`, "booking.updated", payload);
  ctx.bus.emit(`user:${b.customerId}`, "booking.updated", payload);
  ctx.bus.emit("admin", "booking.updated", payload);
}

export async function activePartnerIds(ctx: AppContext, bookingId: string) {
  const rows = await ctx.db
    .select({ partnerId: jobAssignments.partnerId })
    .from(jobAssignments)
    .where(and(eq(jobAssignments.bookingId, bookingId), eq(jobAssignments.active, true)));
  return rows.map((r) => r.partnerId);
}

export async function partnerFirstNames(ctx: AppContext, bookingId: string) {
  const ids = await activePartnerIds(ctx, bookingId);
  if (!ids.length) return "Your cleaner";
  const rows = await ctx.db.select({ name: users.name }).from(users).where(inArray(users.id, ids));
  return rows.map((r) => shortName(r.name)).join(" & ");
}

/** "Sofia Ramirez" → "Sofia R." */
export function shortName(name: string | null | undefined) {
  if (!name) return "Your cleaner";
  const [first, last] = name.trim().split(/\s+/);
  return last ? `${first} ${last[0]}.` : first!;
}

/** Copies the service checklist (plus booked extras) onto the booking. */
export async function ensureChecklist(ctx: AppContext, b: Booking) {
  const existing = await ctx.db.query.checklistItems.findFirst({ where: eq(checklistItems.bookingId, b.id) });
  if (existing) return;
  const service = await ctx.db.query.services.findFirst({ where: eq(services.id, b.serviceId) });
  const template = includedChecklist(service?.checklist);
  const extras = (b.price as { addons?: { nameEn: string }[] }).addons ?? [];
  let order = 0;
  const rows = template.flatMap((r) => r.tasks.map((task) => ({ bookingId: b.id, room: r.room, task, sortOrder: order++ })));
  for (const a of extras) rows.push({ bookingId: b.id, room: "Extras", task: a.nameEn, sortOrder: order++, isAddon: true } as (typeof rows)[number]);
  if (rows.length) await ctx.db.insert(checklistItems).values(rows);
}

const STAMP: Partial<Record<JobStatus, keyof Booking>> = { completed: "completedAt", closed: "closedAt", cancelled: "cancelledAt" };

/**
 * Moves a booking to a new status. Checks the status rules (@petals/shared),
 * guards against two changes racing, logs the timeline, updates every open
 * screen, and runs what follows (dispatch, notifications, payouts…).
 */
export async function transition(
  ctx: AppContext,
  bookingId: string,
  to: JobStatus,
  actor: Actor,
  opts: { message?: string; meta?: unknown; force?: boolean; set?: Partial<typeof bookings.$inferInsert> } = {},
): Promise<Booking> {
  const b = await getBooking(ctx, bookingId);
  if (b.status === to) return b;
  if (!opts.force && !canTransition(b.status, to, actor.role)) {
    throw new AppError(409, "invalid_status_change", `Can't go from ${b.status} to ${to}`);
  }
  const stamp = STAMP[to];
  const [updated] = await ctx.db
    .update(bookings)
    .set({ status: to, ...(stamp && { [stamp]: ctx.now() }), ...opts.set })
    .where(and(eq(bookings.id, bookingId), eq(bookings.status, b.status)))
    .returning();
  if (!updated) throw new AppError(409, "booking_changed", "This booking just changed. Refresh and try again.");

  await logEvent(ctx, bookingId, "status_changed", actor, { fromStatus: b.status, toStatus: to, message: opts.message, meta: opts.meta });
  broadcastBooking(ctx, updated);
  await afterTransition(ctx, b.status, updated);
  return updated;
}

async function afterTransition(ctx: AppContext, from: JobStatus, b: Booking) {
  const svc = await ctx.db.query.services.findFirst({ where: eq(services.id, b.serviceId), columns: { nameEn: true } });
  switch (b.status) {
    case "confirmed": {
      await ensureChecklist(ctx, b);
      const dispatch = await getSetting(ctx, "dispatch");
      const runAt = new Date(Math.max(ctx.now().getTime(), b.startAt.getTime() - dispatch.assignHoursBefore * 3600_000));
      await enqueue(ctx, "dispatch.run", { bookingId: b.id }, { runAt, dedupeKey: `dispatch:${b.id}` });
      await cancelJob(ctx, `hold:${b.id}`);
      if (from === "requested") await notify(ctx, b.customerId, "booking_confirmed", { service: svc?.nameEn ?? "Cleaning", when: b.startAt, total: { usd: b.totalFils } }, { bookingId: b.id });
      break;
    }
    case "partner_assigned": {
      await notify(ctx, b.customerId, "partner_assigned", { partner: await partnerFirstNames(ctx, b.id), when: b.startAt }, { bookingId: b.id });
      const grace = (await getSetting(ctx, "partnerPay")).lateGraceMinutes;
      await enqueue(ctx, "booking.late_check", { bookingId: b.id }, { runAt: addMinutes(b.startAt, grace), dedupeKey: `late:${b.id}` });
      break;
    }
    case "on_the_way":
      await notify(ctx, b.customerId, "partner_on_the_way", { partner: await partnerFirstNames(ctx, b.id), eta: 15 }, { bookingId: b.id });
      break;
    case "arrived":
      await notify(ctx, b.customerId, "partner_arrived", { partner: await partnerFirstNames(ctx, b.id) }, { bookingId: b.id });
      break;
    case "completed": {
      const cfg = await getSetting(ctx, "booking");
      await enqueue(ctx, "booking.auto_close", { bookingId: b.id }, { runAt: addMinutes(ctx.now(), cfg.autoCloseHours * 60), dedupeKey: `close:${b.id}` });
      await notify(ctx, b.customerId, "job_completed", {}, { bookingId: b.id });
      break;
    }
    case "closed":
      await cancelJob(ctx, `close:${b.id}`);
      await settleBooking(ctx, b.id);
      break;
    case "cancelled":
    case "rescheduled": {
      await ctx.db
        .update(jobOffers)
        .set({ status: "withdrawn", respondedAt: ctx.now() })
        .where(and(eq(jobOffers.bookingId, b.id), eq(jobOffers.status, "pending")));
      const partners = await activePartnerIds(ctx, b.id);
      await ctx.db.update(jobAssignments).set({ active: false }).where(and(eq(jobAssignments.bookingId, b.id), eq(jobAssignments.active, true)));
      for (const p of partners) {
        await notify(ctx, p, "job_unassigned", { ref: b.ref, when: b.startAt }, { bookingId: b.id });
        ctx.bus.emit(`user:${p}`, "job.removed", { bookingId: b.id });
      }
      await cancelJob(ctx, `dispatch:${b.id}`);
      await cancelJob(ctx, `hold:${b.id}`);
      await cancelJob(ctx, `late:${b.id}`);
      if (b.status === "rescheduled") {
        // Look for cleaners for the new time straight away (preferring the previous one).
        await enqueue(ctx, "dispatch.run", { bookingId: b.id }, { dedupeKey: `dispatch:${b.id}` });
      }
      break;
    }
    default:
      break;
  }
}
