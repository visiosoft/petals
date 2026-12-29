import { and, asc, count, desc, eq, gte, inArray, lt, or, sql } from "drizzle-orm";
import type { AppContext } from "../../context";
import {
  bookings,
  broadcasts,
  extraCharges,
  issues,
  jobAssignments,
  locationPings,
  partnerProfiles,
  services,
  sosEvents,
  users,
  zones,
} from "../../db/schema";
import { AppError } from "../../lib/errors";
import { enqueue } from "../../lib/queue";
import { TIME_ZONE, addMinutes, localDayOffset, localDayStart, localParts, fromLocal } from "../../lib/time";
import { notify } from "../notifications/notify";
import { shortName } from "../bookings/booking.state";
import { NO_SIGNAL_MS, activeJobs, presenceOf } from "../jobs/presence";
import { getSetting } from "../settings/settings.service";

const LIVE: ("partner_assigned" | "on_the_way" | "arrived" | "in_progress")[] = ["partner_assigned", "on_the_way", "arrived", "in_progress"];

async function bookingRows(ctx: AppContext, from: Date, to: Date, zoneId?: string) {
  const rows = await ctx.db
    .select({ b: bookings, serviceEn: services.nameEn, customer: users.name })
    .from(bookings)
    .innerJoin(services, eq(services.id, bookings.serviceId))
    .innerJoin(users, eq(users.id, bookings.customerId))
    .where(and(gte(bookings.startAt, from), lt(bookings.startAt, to), ...(zoneId ? [eq(bookings.zoneId, zoneId)] : [])))
    .orderBy(asc(bookings.startAt));
  const ids = rows.map((r) => r.b.id);
  const partners = ids.length
    ? await ctx.db
        .select({ bookingId: jobAssignments.bookingId, partnerId: jobAssignments.partnerId, name: users.name, startedTripAt: jobAssignments.startedTripAt, checkedInAt: jobAssignments.checkedInAt })
        .from(jobAssignments)
        .innerJoin(users, eq(users.id, jobAssignments.partnerId))
        .where(and(inArray(jobAssignments.bookingId, ids), eq(jobAssignments.active, true)))
    : [];
  return rows.map(({ b, serviceEn, customer }) => {
    const ps = partners.filter((p) => p.bookingId === b.id);
    return {
      id: b.id,
      ref: b.ref,
      status: b.status,
      serviceEn,
      customer,
      area: (b.addressSnapshot as { area?: string }).area ?? "",
      zoneId: b.zoneId,
      startAt: b.startAt,
      endAt: b.endAt,
      durationMin: b.durationMin,
      cleaners: b.cleaners,
      totalFils: b.totalFils,
      paymentMethod: b.paymentMethod,
      paymentStatus: b.paymentStatus,
      lateMinutes: b.lateMinutes,
      lat: b.lat,
      lng: b.lng,
      businessId: b.businessId,
      partners: ps.map((p) => ({ id: p.partnerId, name: shortName(p.name), startedTripAt: p.startedTripAt, checkedInAt: p.checkedInAt })),
    };
  });
}

/** Paid extra charges per booking (amount before tax, and tax), for revenue figures. */
async function paidExtras(ctx: AppContext, bookingIds: string[]) {
  const rows = bookingIds.length ? await ctx.db.select().from(extraCharges).where(and(inArray(extraCharges.bookingId, bookingIds), eq(extraCharges.status, "paid"))) : [];
  const byBooking = new Map<string, { amountFils: number; vatFils: number }>();
  for (const e of rows) {
    const sum = byBooking.get(e.bookingId) ?? { amountFils: 0, vatFils: 0 };
    byBooking.set(e.bookingId, { amountFils: sum.amountFils + e.amountFils, vatFils: sum.vatFils + e.vatFils });
  }
  return byBooking;
}

/** Admin › Overview. */
export async function overview(ctx: AppContext, zoneId?: string) {
  const now = ctx.now();
  const today = localDayStart(now);
  const lastWeekSameDay = localDayOffset(now, -7);
  const [todayRows, lastWeekRows] = await Promise.all([bookingRows(ctx, today, localDayOffset(now, 1), zoneId), bookingRows(ctx, lastWeekSameDay, localDayOffset(now, -6), zoneId)]);
  const notCancelled = (r: { status: string }) => r.status !== "cancelled";
  const extras = await paidExtras(ctx, [...todayRows, ...lastWeekRows].map((r) => r.id));
  const withExtras = (r: { id: string; totalFils: number }) => r.totalFils + (extras.get(r.id)?.amountFils ?? 0) + (extras.get(r.id)?.vatFils ?? 0);
  const revenue = (rs: typeof todayRows) => rs.filter((r) => notCancelled(r) && r.paymentStatus !== "unpaid").reduce((s, r) => s + withExtras(r), 0);

  const weekAgo = addMinutes(now, -7 * 1440);
  const [finished] = await ctx.db.select({ n: count() }).from(bookings).where(and(gte(bookings.startAt, weekAgo), lt(bookings.startAt, now), inArray(bookings.status, ["completed", "closed", "disputed"])));
  const [cancelledByUs] = await ctx.db
    .select({ n: count() })
    .from(bookings)
    .where(and(gte(bookings.startAt, weekAgo), lt(bookings.startAt, now), eq(bookings.status, "cancelled"), sql`${bookings.cancelledByRole} in ('system','partner')`));
  const [openDisputes] = await ctx.db.select({ n: count() }).from(issues).where(and(eq(issues.isDispute, true), inArray(issues.status, ["open", "waiting_customer", "escalated"])));
  const [applications] = await ctx.db.select({ n: count() }).from(partnerProfiles).where(eq(partnerProfiles.applicationStatus, "submitted"));
  const byHour = (rs: typeof todayRows) => {
    const h: Record<string, number> = {};
    for (const r of rs.filter(notCancelled)) {
      const hour = localParts(r.startAt).time.slice(0, 2);
      h[hour] = (h[hour] ?? 0) + 1;
    }
    return h;
  };
  // This week, Monday to Sunday, for the revenue chart.
  const monday = -((new Date(`${localParts(now).date}T00:00:00Z`).getUTCDay() + 6) % 7);
  const weekDays = await Promise.all(
    Array.from({ length: 7 }, async (_, i) => {
      const from = localDayOffset(now, monday + i);
      const rows = await bookingRows(ctx, from, localDayOffset(now, monday + i + 1), zoneId);
      return { date: localParts(from).date, rows };
    }),
  );
  const weekExtras = await paidExtras(ctx, weekDays.flatMap((d) => d.rows.map((r) => r.id)));
  const weekRevenue = weekDays.map((d) => ({
    date: d.date,
    revenueFils: d.rows.filter(notCancelled).reduce((s, r) => s + r.totalFils + (weekExtras.get(r.id)?.amountFils ?? 0) + (weekExtras.get(r.id)?.vatFils ?? 0), 0),
  }));
  const byService = new Map<string, number>();
  for (const r of weekDays.flatMap((d) => d.rows).filter(notCancelled)) byService.set(r.serviceEn, (byService.get(r.serviceEn) ?? 0) + r.totalFils);
  const running = todayRows.filter((r) => LIVE.includes(r.status as (typeof LIVE)[number]) && r.status !== "partner_assigned").length;
  const finishedToday = todayRows.filter((r) => ["completed", "closed", "disputed"].includes(r.status)).length;
  // Waiting on the office: requests to approve, and approved visits from today on with no cleaner.
  const [toApprove] = await ctx.db.select({ n: count() }).from(bookings).where(and(eq(bookings.status, "requested"), gte(bookings.startAt, today)));
  const [toAssign] = await ctx.db.select({ n: count() }).from(bookings).where(and(inArray(bookings.status, ["confirmed", "rescheduled"]), gte(bookings.startAt, today)));
  const late = todayRows.filter((r) => (r.lateMinutes ?? 0) > 0 && notCancelled(r));
  const done = finished?.n ?? 0;
  return {
    date: localParts(now).date,
    bookingsToday: todayRows.filter(notCancelled).length,
    bookingsLastWeek: lastWeekRows.filter(notCancelled).length,
    liveJobs: todayRows.filter((r) => LIVE.includes(r.status as (typeof LIVE)[number])).length,
    inProgress: todayRows.filter((r) => r.status === "in_progress").length,
    onTheWay: todayRows.filter((r) => r.status === "on_the_way").length,
    revenueTodayFils: revenue(todayRows),
    revenueLastWeekFils: revenue(lastWeekRows),
    completionRatePct: done + (cancelledByUs?.n ?? 0) ? Math.round((done / (done + (cancelledByUs?.n ?? 0))) * 1000) / 10 : 100,
    lateArrivals: late.length,
    lateOver15: late.filter((r) => (r.lateMinutes ?? 0) > 15).length,
    openDisputes: openDisputes?.n ?? 0,
    partnerApplications: applications?.n ?? 0,
    byHourToday: byHour(todayRows),
    byHourLastWeek: byHour(lastWeekRows),
    todayWork: { done: finishedToday, running, notStarted: todayRows.filter(notCancelled).length - finishedToday - running },
    weekRevenue,
    serviceTotals: [...byService].map(([serviceEn, totalFils]) => ({ serviceEn, totalFils })).sort((a, b) => b.totalFils - a.totalFils),
    toApprove: toApprove?.n ?? 0,
    toAssign: toAssign?.n ?? 0,
    liveTable: todayRows.filter((r) => notCancelled(r) && !["closed"].includes(r.status)).slice(0, 50),
    needsAttention: (await liveAlerts(ctx)).slice(0, 10),
  };
}

/** Admin › Live operations: today's jobs by status, partners online, alerts. Refreshed by websocket events. */
export async function liveBoard(ctx: AppContext, zoneId?: string) {
  const today = localDayStart(ctx.now());
  const rows = await bookingRows(ctx, today, localDayOffset(ctx.now(), 1), zoneId);
  const unassigned = rows.filter((r) => ["confirmed", "rescheduled"].includes(r.status));
  const columns = {
    unassigned,
    partner_assigned: rows.filter((r) => r.status === "partner_assigned"),
    on_the_way: rows.filter((r) => r.status === "on_the_way"),
    arrived: rows.filter((r) => r.status === "arrived"),
    in_progress: rows.filter((r) => r.status === "in_progress"),
    completed: rows.filter((r) => ["completed", "closed", "disputed"].includes(r.status)),
  };
  const duty = await cleanersOnDuty(ctx);
  const online = duty.filter((p) => p.online);
  const busy = new Set(rows.filter((r) => LIVE.includes(r.status as (typeof LIVE)[number])).flatMap((r) => r.partners.map((p) => p.id)));
  const zoneList = await ctx.db.select().from(zones).where(eq(zones.active, true));
  return {
    at: ctx.now(),
    columns,
    partners: duty.map((p) => ({ ...p, name: shortName(p.name), busy: busy.has(p.id) || !!p.job })),
    zones: zoneList.map((z) => ({ id: z.id, nameEn: z.nameEn, lat: z.lat, lng: z.lng, online: online.filter((p) => p.zoneIds.includes(z.id)).length })),
    alerts: await liveAlerts(ctx),
  };
}

/** Every cleaner who is online or on a job, with where they are relative to that job. */
export async function cleanersOnDuty(ctx: AppContext) {
  const jobs = await activeJobs(ctx);
  const onJob = [...new Set(jobs.map((j) => j.a.partnerId))];
  const rows = await ctx.db
    .select({ id: users.id, name: users.name, phone: users.phone, online: partnerProfiles.online, lat: partnerProfiles.lastLat, lng: partnerProfiles.lastLng, lastSeenAt: partnerProfiles.lastSeenAt, zoneIds: partnerProfiles.zoneIds, skills: partnerProfiles.skills })
    .from(partnerProfiles)
    .innerJoin(users, eq(users.id, partnerProfiles.userId))
    .where(onJob.length ? or(eq(partnerProfiles.online, true), inArray(partnerProfiles.userId, onJob)) : eq(partnerProfiles.online, true));
  const { checkInRadiusM } = await getSetting(ctx, "booking");
  const now = ctx.now();
  return rows.map((p) => {
    const mine = jobs.filter((j) => j.a.partnerId === p.id);
    const j = mine.find((x) => !x.a.checkedInAt) ?? mine[0];
    const position = p.lat != null && p.lng != null ? { lat: p.lat, lng: p.lng } : null;
    const where = presenceOf({ job: j ? { checkedIn: !!j.a.checkedInAt, lat: j.b.lat, lng: j.b.lng } : null, position, lastSeenAt: p.lastSeenAt, now, siteRadiusM: checkInRadiusM });
    return { ...p, ...where, job: j ? { id: j.b.id, ref: j.b.ref, status: j.b.status, checkedIn: !!j.a.checkedInAt, lat: j.b.lat, lng: j.b.lng } : null };
  });
}

/** Where a cleaner has been since midnight California time (admin route history). */
export async function partnerTrail(ctx: AppContext, partnerId: string) {
  return ctx.db
    .select({ lat: locationPings.lat, lng: locationPings.lng, at: locationPings.recordedAt, bookingId: locationPings.bookingId })
    .from(locationPings)
    .where(and(eq(locationPings.partnerId, partnerId), gte(locationPings.recordedAt, localDayStart(ctx.now()))))
    .orderBy(asc(locationPings.recordedAt))
    .limit(3000);
}

const clockTime = (d: Date) => new Intl.DateTimeFormat("en-US", { timeZone: TIME_ZONE, hour: "numeric", minute: "2-digit" }).format(d);

/** Everything ops should look at now (design: Alerts panel). */
export async function liveAlerts(ctx: AppContext) {
  const now = ctx.now();
  const soon = addMinutes(now, 3 * 60);
  const alerts: { type: string; bookingId?: string; ref?: string; message: string; at?: Date; severity: "high" | "medium" | "low"; meta?: unknown }[] = [];

  const sos = await ctx.db.select({ s: sosEvents, name: users.name, phone: users.phone }).from(sosEvents).innerJoin(users, eq(users.id, sosEvents.partnerId)).where(eq(sosEvents.status, "active"));
  for (const { s, name, phone } of sos) alerts.push({ type: "sos", message: `SOS · ${name ?? "Partner"} · ${phone ?? ""}`, at: s.createdAt, severity: "high", meta: { sosId: s.id, lat: s.lat, lng: s.lng, bookingId: s.bookingId } });

  const unassigned = await ctx.db
    .select()
    .from(bookings)
    .where(and(inArray(bookings.status, ["confirmed", "rescheduled"]), lt(bookings.startAt, soon), gte(bookings.startAt, addMinutes(now, -60))));
  for (const b of unassigned) alerts.push({ type: "unassigned", bookingId: b.id, ref: b.ref, message: `${b.ref} · ${(b.addressSnapshot as { area?: string }).area ?? ""} · starts ${clockTime(b.startAt)}`, at: b.startAt, severity: "high" });

  const late = await ctx.db
    .select()
    .from(bookings)
    .where(and(inArray(bookings.status, ["partner_assigned", "on_the_way"]), lt(bookings.startAt, now), gte(bookings.startAt, addMinutes(now, -12 * 60))));
  for (const b of late) {
    const minutes = Math.floor((now.getTime() - b.startAt.getTime()) / 60_000);
    alerts.push({ type: "late", bookingId: b.id, ref: b.ref, message: `${b.ref} · ${minutes} min late`, at: b.startAt, severity: minutes > 15 ? "high" : "medium", meta: { minutes } });
  }

  const over = await ctx.db.select().from(bookings).where(and(eq(bookings.status, "in_progress"), lt(bookings.endAt, addMinutes(now, -20))));
  for (const b of over) alerts.push({ type: "over_time", bookingId: b.id, ref: b.ref, message: `${b.ref} · ${Math.floor((now.getTime() - b.endAt.getTime()) / 60_000)} min past booked end`, severity: "medium" });

  const approvals = await ctx.db.select({ e: extraCharges, ref: bookings.ref }).from(extraCharges).innerJoin(bookings, eq(bookings.id, extraCharges.bookingId)).where(eq(extraCharges.status, "pending"));
  for (const { e, ref } of approvals) alerts.push({ type: "approval", bookingId: e.bookingId, ref, message: `${ref} · ${e.description} waiting on customer`, at: e.createdAt, severity: "low" });

  for (const p of await cleanersOnDuty(ctx)) {
    if (!p.job?.checkedIn) continue;
    const who = `${p.job.ref} · ${shortName(p.name)}`;
    if (p.state === "away") alerts.push({ type: "away_from_site", bookingId: p.job.id, ref: p.job.ref, message: `${who} is ${(p.distanceM! / 1609.344).toFixed(1)} mi from the job`, at: p.lastSeenAt!, severity: "medium" });
    else if (p.state === "no_signal") alerts.push({ type: "no_signal", bookingId: p.job.id, ref: p.job.ref, message: `${who} · no location for over ${NO_SIGNAL_MS / 60_000} min`, severity: "low" });
  }

  const order = { high: 0, medium: 1, low: 2 };
  return alerts.sort((a, b) => order[a.severity] - order[b.severity]);
}

/** Admin › Bookings table with filters and paging. */
export async function adminBookingList(
  ctx: AppContext,
  f: { status?: string[]; zoneIds?: string[]; serviceIds?: string[]; from?: Date; to?: Date; q?: string; customerId?: string; partnerId?: string; businessId?: string; page?: number; pageSize?: number },
) {
  const pageSize = Math.min(200, f.pageSize ?? 25);
  const page = Math.max(1, f.page ?? 1);
  const q = f.q?.trim();
  const where = and(
    ...(f.status?.length ? [inArray(bookings.status, f.status as (typeof bookings.$inferSelect)["status"][])] : []),
    ...(f.zoneIds?.length ? [inArray(bookings.zoneId, f.zoneIds)] : []),
    ...(f.serviceIds?.length ? [inArray(bookings.serviceId, f.serviceIds)] : []),
    ...(f.from ? [gte(bookings.startAt, f.from)] : []),
    ...(f.to ? [lt(bookings.startAt, f.to)] : []),
    ...(f.customerId ? [eq(bookings.customerId, f.customerId)] : []),
    ...(f.businessId ? [eq(bookings.businessId, f.businessId)] : []),
    ...(f.partnerId ? [sql`exists (select 1 from job_assignments ja where ja.booking_id = ${bookings.id} and ja.partner_id = ${f.partnerId})`] : []),
    ...(q ? [sql`(${bookings.ref} ilike ${"%" + q + "%"} or ${users.name} ilike ${"%" + q + "%"} or ${users.phone} ilike ${"%" + q.replace(/\s/g, "") + "%"})`] : []),
  );
  const [total] = await ctx.db.select({ n: count() }).from(bookings).innerJoin(users, eq(users.id, bookings.customerId)).where(where);
  const rows = await ctx.db
    .select({ b: bookings, serviceEn: services.nameEn, customer: users.name, phone: users.phone })
    .from(bookings)
    .innerJoin(services, eq(services.id, bookings.serviceId))
    .innerJoin(users, eq(users.id, bookings.customerId))
    .where(where)
    .orderBy(desc(bookings.startAt))
    .limit(pageSize)
    .offset((page - 1) * pageSize);
  const ids = rows.map((r) => r.b.id);
  const partners = ids.length
    ? await ctx.db
        .select({ bookingId: jobAssignments.bookingId, name: users.name })
        .from(jobAssignments)
        .innerJoin(users, eq(users.id, jobAssignments.partnerId))
        .where(and(inArray(jobAssignments.bookingId, ids), eq(jobAssignments.active, true)))
    : [];
  return {
    total: total?.n ?? 0,
    page,
    pageSize,
    rows: rows.map(({ b, serviceEn, customer, phone }) => ({
      id: b.id,
      ref: b.ref,
      status: b.status,
      startAt: b.startAt,
      durationMin: b.durationMin,
      units: b.units,
      customer,
      phone,
      businessId: b.businessId,
      serviceEn,
      area: (b.addressSnapshot as { area?: string }).area ?? "",
      partners: partners.filter((p) => p.bookingId === b.id).map((p) => shortName(p.name)),
      paymentMethod: b.paymentMethod,
      paymentStatus: b.paymentStatus,
      totalFils: b.totalFils,
    })),
  };
}

// ── Reports ──────────────────────────────────────────────────────────────────

export async function reports(ctx: AppContext, opts: { months?: number; zoneId?: string } = {}) {
  const months = opts.months ?? 6;
  const now = localParts(ctx.now()).date;
  const [y, m] = now.split("-").map(Number) as [number, number];
  const monthKeys = Array.from({ length: months }, (_, i) => {
    const d = new Date(Date.UTC(y, m - 1 - (months - 1 - i), 1));
    return d.toISOString().slice(0, 7);
  });
  const from = fromLocal(`${monthKeys[0]}-01`);
  const to = localDayOffset(ctx.now(), 1);
  const zone = opts.zoneId ? [eq(bookings.zoneId, opts.zoneId)] : [];
  const rows = await ctx.db
    .select({ b: bookings, serviceEn: services.nameEn })
    .from(bookings)
    .innerJoin(services, eq(services.id, bookings.serviceId))
    .where(and(gte(bookings.startAt, from), lt(bookings.startAt, to), ...zone));

  const monthOf = (d: Date) => localParts(d).date.slice(0, 7);
  const done = rows.filter((r) => ["completed", "closed", "disputed"].includes(r.b.status));
  const extras = await paidExtras(ctx, done.map((r) => r.b.id));
  const revenueByMonth = monthKeys.map((k) => ({ month: k, revenueFils: done.filter((r) => monthOf(r.b.startAt) === k).reduce((s, r) => s + r.b.subtotalFils + (extras.get(r.b.id)?.amountFils ?? 0), 0), bookings: done.filter((r) => monthOf(r.b.startAt) === k).length }));

  const thisMonth = monthKeys[monthKeys.length - 1]!;
  const mixRows = done.filter((r) => monthOf(r.b.startAt) === thisMonth);
  const mix: Record<string, number> = {};
  for (const r of mixRows) mix[r.serviceEn] = (mix[r.serviceEn] ?? 0) + 1;
  const serviceMix = Object.entries(mix)
    .map(([service, n]) => ({ service, pct: Math.round((n / Math.max(1, mixRows.length)) * 100), count: n }))
    .sort((a, b) => b.count - a.count);

  const cancelled = rows.filter((r) => r.b.status === "cancelled" && monthOf(r.b.startAt) === thisMonth);
  const reasons: Record<string, number> = {};
  for (const r of cancelled) reasons[r.b.cancelReason ?? "Other"] = (reasons[r.b.cancelReason ?? "Other"] ?? 0) + 1;
  const cancellationReasons = Object.entries(reasons)
    .map(([reason, n]) => ({ reason, pct: Math.round((n / Math.max(1, cancelled.length)) * 100), count: n }))
    .sort((a, b) => b.count - a.count);

  // Repeat rate: of customers whose first booking was in month M, % who booked again in M+1..M+3.
  const all = await ctx.db.select({ customerId: bookings.customerId, startAt: bookings.startAt }).from(bookings).where(sql`${bookings.status} <> 'cancelled'`).orderBy(asc(bookings.startAt));
  const firstMonth = new Map<string, string>();
  const monthsBooked = new Map<string, Set<string>>();
  for (const r of all) {
    const k = monthOf(r.startAt);
    if (!firstMonth.has(r.customerId)) firstMonth.set(r.customerId, k);
    monthsBooked.set(r.customerId, (monthsBooked.get(r.customerId) ?? new Set()).add(k));
  }
  const shift = (k: string, n: number) => {
    const [yy, mm] = k.split("-").map(Number) as [number, number];
    return new Date(Date.UTC(yy, mm - 1 + n, 1)).toISOString().slice(0, 7);
  };
  const repeatRate = monthKeys.slice(0, -1).map((k) => {
    const cohort = [...firstMonth.entries()].filter(([, f]) => f === k).map(([c]) => c);
    const pct = (n: number) => {
      const target = shift(k, n);
      if (target > thisMonth) return null;
      return cohort.length ? Math.round((cohort.filter((c) => monthsBooked.get(c)?.has(target)).length / cohort.length) * 100) : 0;
    };
    return { cohort: k, customers: cohort.length, m1: pct(1), m2: pct(2), m3: pct(3) };
  });

  const partners = await ctx.db
    .select({ id: users.id, name: users.name, p: partnerProfiles })
    .from(partnerProfiles)
    .innerJoin(users, eq(users.id, partnerProfiles.userId))
    .where(eq(partnerProfiles.applicationStatus, "approved"));
  const partnerPerformance = partners
    .map(({ id, name, p }) => {
      const rating = p.ratingCount ? p.ratingSum / p.ratingCount : 0;
      const onTime = p.jobsDone ? (p.jobsDone - p.lateArrivals) / p.jobsDone : 1;
      return { id, name: shortName(name), jobs: p.jobsDone, rating: Math.round(rating * 10) / 10, onTimePct: Math.round(onTime * 100), score: Math.round(rating * 12 + onTime * 40) };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 10);

  return { months: monthKeys, revenueByMonth, serviceMix, cancellationReasons, repeatRate, partnerPerformance };
}

// ── Broadcasts ───────────────────────────────────────────────────────────────

export interface Audience {
  role: "customer" | "partner";
  zoneIds?: string[];
  inactiveDays?: number;
}

export async function audienceUsers(ctx: AppContext, a: Audience) {
  const base = await ctx.db.select({ id: users.id, phone: users.phone, locale: users.locale }).from(users).where(and(eq(users.role, a.role), eq(users.status, "active")));
  let list = base;
  if (a.role === "customer" && (a.zoneIds?.length || a.inactiveDays)) {
    const recent = a.inactiveDays
      ? new Set((await ctx.db.select({ c: bookings.customerId }).from(bookings).where(gte(bookings.startAt, addMinutes(ctx.now(), -a.inactiveDays * 1440)))).map((r) => r.c))
      : null;
    const inZone = a.zoneIds?.length
      ? new Set((await ctx.db.select({ c: bookings.customerId }).from(bookings).where(inArray(bookings.zoneId, a.zoneIds))).map((r) => r.c))
      : null;
    list = list.filter((u) => (!recent || !recent.has(u.id)) && (!inZone || inZone.has(u.id)));
  }
  if (a.role === "partner" && a.zoneIds?.length) {
    const ps = await ctx.db.select({ id: partnerProfiles.userId, zoneIds: partnerProfiles.zoneIds }).from(partnerProfiles);
    const keep = new Set(ps.filter((p) => p.zoneIds.some((z) => a.zoneIds!.includes(z))).map((p) => p.id));
    list = list.filter((u) => keep.has(u.id));
  }
  return list;
}

export async function scheduleBroadcast(ctx: AppContext, adminId: string, input: { channel: "push" | "sms"; audience: Audience; title?: string; messageEn: string; messageEs: string; scheduledAt?: Date }) {
  const at = input.scheduledAt ?? ctx.now();
  if (at < addMinutes(ctx.now(), -1)) throw new AppError(400, "in_past", "Pick a time in the future");
  const [row] = await ctx.db
    .insert(broadcasts)
    .values({ channel: input.channel, audience: { ...input.audience, title: input.title ?? "Petals Cleaning" }, messageEn: input.messageEn, messageEs: input.messageEs, scheduledAt: at, createdBy: adminId })
    .returning();
  await enqueue(ctx, "broadcast.send", { broadcastId: row!.id }, { runAt: at, dedupeKey: `broadcast:${row!.id}` });
  return row!;
}

export async function sendBroadcastJob(ctx: AppContext, payload: Record<string, unknown>) {
  const b = await ctx.db.query.broadcasts.findFirst({ where: eq(broadcasts.id, payload.broadcastId as string) });
  if (!b || b.sentAt) return;
  const audience = b.audience as Audience & { title?: string };
  const people = await audienceUsers(ctx, audience);
  for (const u of people) {
    const text = u.locale === "es" ? b.messageEs : b.messageEn;
    if (b.channel === "sms" && u.phone) await ctx.sms.send(u.phone, `Petals: ${text}`).catch(() => undefined);
    else await notify(ctx, u.id, "broadcast", { title: audience.title ?? "Petals Cleaning", message: text });
  }
  await ctx.db.update(broadcasts).set({ sentAt: ctx.now(), recipientCount: people.length }).where(eq(broadcasts.id, b.id));
}

export async function listBroadcasts(ctx: AppContext) {
  return ctx.db.select().from(broadcasts).orderBy(desc(broadcasts.scheduledAt)).limit(50);
}

