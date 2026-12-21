import { and, eq, gte, inArray, lte, lt, gt } from "drizzle-orm";
import type { AppContext } from "../../context";
import { bookings, jobAssignments, partnerDocuments, partnerProfiles, partnerTimeOff, services, timeRules, users, type PartnerProfile } from "../../db/schema";
import { AppError } from "../../lib/errors";
import { addDays, addMinutes, localParts, fromLocal, minutesToTime, timeToMinutes } from "../../lib/time";
import { getSetting } from "../settings/settings.service";

export interface Availability {
  days: string[];
  from: string;
  to: string;
  maxJobsPerDay: number;
  maxKm: number;
  breakMin: number;
  autoAccept: boolean;
}

/** Documents a partner must hold (and keep valid) to get jobs. */
export const REQUIRED_DOCUMENTS = ["id_front", "id_back", "work_authorization"] as const;

/** Approved, active partners with valid documents who do this service. */
export async function eligiblePartners(ctx: AppContext, serviceSlug: string, onDate: string) {
  const rows = await ctx.db
    .select({ p: partnerProfiles })
    .from(partnerProfiles)
    .innerJoin(users, eq(users.id, partnerProfiles.userId))
    .where(and(eq(partnerProfiles.applicationStatus, "approved"), eq(users.status, "active")));
  const withSkill = rows.map((r) => r.p).filter((p) => p.skills.includes(serviceSlug));
  if (!withSkill.length) return [];
  const expired = await ctx.db
    .select({ partnerId: partnerDocuments.partnerId })
    .from(partnerDocuments)
    .where(and(inArray(partnerDocuments.partnerId, withSkill.map((p) => p.userId)), lt(partnerDocuments.expiresOn, onDate), inArray(partnerDocuments.type, [...REQUIRED_DOCUMENTS])));
  const timeOff = await ctx.db
    .select({ partnerId: partnerTimeOff.partnerId })
    .from(partnerTimeOff)
    .where(and(lte(partnerTimeOff.fromDate, onDate), gte(partnerTimeOff.toDate, onDate)));
  const blocked = new Set([...expired, ...timeOff].map((r) => r.partnerId));
  return withSkill.filter((p) => !blocked.has(p.userId));
}

/** Partners' existing jobs that overlap [from, to) — including the break between jobs. */
export async function busyPartnerIds(ctx: AppContext, partnerIds: string[], from: Date, to: Date, breakMin = 30, excludeBookingId?: string) {
  if (!partnerIds.length) return new Set<string>();
  const rows = await ctx.db
    .select({ partnerId: jobAssignments.partnerId, bookingId: bookings.id })
    .from(jobAssignments)
    .innerJoin(bookings, eq(bookings.id, jobAssignments.bookingId))
    .where(
      and(
        inArray(jobAssignments.partnerId, partnerIds),
        eq(jobAssignments.active, true),
        lt(bookings.startAt, addMinutes(to, breakMin)),
        gt(bookings.endAt, addMinutes(from, -breakMin)),
        inArray(bookings.status, ["partner_assigned", "on_the_way", "arrived", "in_progress", "rescheduled", "confirmed"]),
      ),
    );
  return new Set(rows.filter((r) => r.bookingId !== excludeBookingId).map((r) => r.partnerId));
}

export function worksAt(p: PartnerProfile, start: Date, durationMin: number, zoneId: string | null) {
  const a = p.availability as Availability & { days: number[] };
  const s = localParts(start);
  if (!a.days.includes(s.dow)) return false;
  if (s.minutes < timeToMinutes(a.from) || s.minutes + durationMin > timeToMinutes(a.to)) return false;
  if (zoneId && p.zoneIds.length && !p.zoneIds.includes(zoneId)) return false;
  return true;
}

/** Partners who do the first service and every extra one (a multi-service visit is done by one team). */
export async function eligibleForAll(ctx: AppContext, firstSlug: string, extraServiceIds: string[], onDate: string) {
  let pool = await eligiblePartners(ctx, firstSlug, onDate);
  if (!extraServiceIds.length) return pool;
  const extra = await ctx.db.select({ slug: services.slug }).from(services).where(inArray(services.id, extraServiceIds));
  for (const e of extra) {
    const ok = new Set((await eligiblePartners(ctx, e.slug, onDate)).map((p) => p.userId));
    pool = pool.filter((p) => ok.has(p.userId));
  }
  return pool;
}

/** Bookable start times for a day, with how many cleaners are free and any price hint (e.g. "−10%"). */
export async function slotsForDay(ctx: AppContext, input: { serviceId: string; date: string; durationMin: number; cleaners: number; zoneId: string | null; extraServiceIds?: string[] }) {
  const service = await ctx.db.query.services.findFirst({ where: eq(services.id, input.serviceId) });
  if (!service) throw new AppError(404, "not_found", "Service not found");
  const [slotCfg, bookingCfg] = await Promise.all([getSetting(ctx, "slots"), getSetting(ctx, "booking")]);
  const partners = await eligibleForAll(ctx, service.slug, input.extraServiceIds ?? [], input.date);
  const noPartnersYet = partners.length === 0;
  const rules = await ctx.db.select().from(timeRules).where(eq(timeRules.active, true));
  const earliest = addMinutes(ctx.now(), bookingCfg.minLeadHours * 60);

  const result: { time: string; startAt: string; free: number; available: boolean; tooSoon: boolean; hint: string | null }[] = [];
  for (let m = timeToMinutes(slotCfg.firstStart); m <= timeToMinutes(slotCfg.lastStart); m += slotCfg.stepMinutes) {
    const time = minutesToTime(m);
    const start = fromLocal(input.date, time);
    const end = addMinutes(start, input.durationMin);
    const candidates = partners.filter((p) => worksAt(p, start, input.durationMin, input.zoneId));
    const busy = await busyPartnerIds(ctx, candidates.map((p) => p.userId), start, end);
    const free = candidates.filter((p) => !busy.has(p.userId)).length;
    const p = localParts(start);
    const rule = rules.find(
      (r) =>
        (!r.serviceId || r.serviceId === service.id) &&
        (!r.days.length || r.days.includes(p.dow)) &&
        (!r.seasonFrom || p.date >= r.seasonFrom) &&
        (!r.seasonTo || p.date <= r.seasonTo) &&
        p.minutes >= timeToMinutes(r.startTime) &&
        p.minutes < timeToMinutes(r.endTime),
    );
    result.push({
      time,
      startAt: start.toISOString(),
      free,
      available: start >= earliest && (noPartnersYet || free >= input.cleaners),
      /** Already past, or inside the minimum notice: not the same as fully booked. */
      tooSoon: start < earliest,
      hint: rule ? `${rule.pctBps > 0 ? "+" : "−"}${Math.abs(rule.pctBps) / 100}%` : null,
    });
  }
  return { date: input.date, slots: result };
}

/** For each of `days`, the most field staff free at any bookable start time of that day. */
export async function dayCapacity(ctx: AppContext, days: string[], input: { serviceId: string; durationMin: number; cleaners: number; zoneId: string | null; extraServiceIds?: string[] }) {
  const out: Record<string, number> = {};
  for (const d of days) {
    const { slots } = await slotsForDay(ctx, { ...input, date: d });
    out[d] = slots.reduce((best, s) => (s.tooSoon ? best : Math.max(best, s.free)), 0);
  }
  return out;
}

/** Which of `days` have at least one start time with enough free field staff for the whole visit. */
export async function freeDaysOf(ctx: AppContext, days: string[], input: { serviceId: string; durationMin: number; cleaners: number; zoneId: string | null; extraServiceIds?: string[] }) {
  const free = await dayCapacity(ctx, days, input);
  return days.filter((d) => (free[d] ?? 0) >= input.cleaners);
}

/** The first of `days` that still has a start time far enough ahead. */
export async function firstBookableDay(ctx: AppContext, days: string[]) {
  const [slots, booking] = await Promise.all([getSetting(ctx, "slots"), getSetting(ctx, "booking")]);
  const first = timeToMinutes(slots.firstStart);
  const last = first + Math.floor((timeToMinutes(slots.lastStart) - first) / slots.stepMinutes) * slots.stepMinutes;
  const earliest = addMinutes(ctx.now(), booking.minLeadHours * 60);
  return days.find((d) => fromLocal(d, minutesToTime(last)) >= earliest) ?? days[0]!;
}

/** The next `days` days, for the date strip. */
export function nextDays(ctx: AppContext, days = 14) {
  const today = localParts(ctx.now()).date;
  return Array.from({ length: days }, (_, i) => addDays(today, i));
}
