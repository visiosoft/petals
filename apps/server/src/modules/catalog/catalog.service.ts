import { and, asc, avg, count, eq, inArray, isNull, ne, or } from "drizzle-orm";
import { calculatePrice, type PriceBreakdown } from "@petals/shared";
import type { AppContext } from "../../context";
import { addons, bookings, promotionRedemptions, promotions, ratings, services, timeRules, zones, type Addon, type Service } from "../../db/schema";
import { AppError } from "../../lib/errors";
import { localParts, timeToMinutes } from "../../lib/time";
import { getSetting } from "../settings/settings.service";
import { includedChecklist } from "./checklist";
import { sizeFees } from "./size-pricing";

/** Our own average is shown only once enough customers have rated, so a handful can't stand for everyone. */
export const MIN_RATINGS_SHOWN = 10;

/** What the customer app may show to earn trust: the owner's Google figures and quotes, and our real ratings. */
async function trustSignals(ctx: AppContext) {
  const [set, [own]] = await Promise.all([getSetting(ctx, "trust"), ctx.db.select({ n: count(), stars: avg(ratings.stars) }).from(ratings)]);
  return {
    google: set.googleRating > 0 && set.googleReviewCount > 0 ? { rating: set.googleRating, count: set.googleReviewCount, url: set.googleReviewsUrl || null } : null,
    customers: own && own.n >= MIN_RATINGS_SHOWN ? { rating: Math.round(Number(own.stars) * 10) / 10, count: own.n } : null,
    testimonials: set.testimonials,
  };
}

export async function getCatalog(ctx: AppContext) {
  const [svc, add, rules, zns, plans, slots, cancellation, dispatch, trust, sizePricing] = await Promise.all([
    ctx.db.select().from(services).where(eq(services.active, true)).orderBy(asc(services.sortOrder)),
    ctx.db.select().from(addons).where(eq(addons.active, true)).orderBy(asc(addons.sortOrder)),
    ctx.db.select().from(timeRules).where(eq(timeRules.active, true)),
    ctx.db.select().from(zones).where(eq(zones.active, true)).orderBy(asc(zones.nameEn)),
    getSetting(ctx, "plans"),
    getSetting(ctx, "slots"),
    getSetting(ctx, "cancellation"),
    getSetting(ctx, "dispatch"),
    trustSignals(ctx),
    getSetting(ctx, "sizePricing"),
  ]);
  return {
    // This list is public: what cleaners are paid never leaves the server through it.
    services: svc.map(({ partnerPayFils: _pay, partnerShareBps: _bps, ...s }) => ({
      ...s,
      checklist: includedChecklist(s.checklist),
      addons: add.filter((a) => a.serviceId === s.id && !a.onSiteOnly).map(({ partnerShareFils: _share, ...a }) => a),
    })),
    timeRules: rules,
    zones: zns,
    plans,
    sizePricing,
    slots,
    cancellation,
    assignHoursBefore: dispatch.assignHoursBefore,
    trust,
  };
}

export type Frequency = "once" | "weekly" | "biweekly" | "monthly";

export interface QuoteInput {
  serviceId: string;
  cleaners?: number;
  durationMin?: number;
  units?: number;
  bringSupplies?: boolean;
  addonIds?: string[];
  /** Left out for an estimate before a time is picked: no time-of-day rules apply. */
  startAt?: Date;
  frequency?: Frequency;
  promoCode?: string | null;
  customerId?: string | null;
  /** Size of the home; only matters when size pricing has fees. */
  bathrooms?: number | null;
  sqft?: number | null;
  /** Admin phone booking: manual discount with a reason. */
  manualDiscountFils?: number;
  /** More services in the same visit (the first service is the fields above). Each is priced on its own and the visit is the sum. */
  extraServices?: ExtraServiceInput[];
}

export interface ExtraServiceInput {
  serviceId: string;
  cleaners?: number;
  durationMin?: number;
  units?: number;
  bringSupplies?: boolean;
  addonIds?: string[];
}

export interface Quote {
  service: Service;
  addons: Addon[];
  cleaners: number;
  durationMin: number;
  units: number | null;
  bringSupplies: boolean;
  breakdown: PriceBreakdown;
  lines: { label: string; amountFils: number; kind: "item" | "discount" | "surcharge" }[];
  subtotalFils: number;
  vatFils: number;
  totalFils: number;
  /** What each assigned cleaner is paid for the job. */
  partnerPayPerCleanerFils: number;
  promotionId: string | null;
  promoDiscountFils: number;
  /** The other services of a multi-service booking (empty for a normal one). Totals above already include them. */
  extras: {
    service: Service;
    units: number | null;
    durationMin: number;
    bringSupplies: boolean;
    subtotalFils: number;
    partnerPayFils: number;
  }[];
}

function ruleApplies(rule: typeof timeRules.$inferSelect, startAt: Date, serviceId: string) {
  if (rule.serviceId && rule.serviceId !== serviceId) return false;
  const p = localParts(startAt);
  if (rule.days.length && !rule.days.includes(p.dow)) return false;
  if (rule.seasonFrom && p.date < rule.seasonFrom) return false;
  if (rule.seasonTo && p.date > rule.seasonTo) return false;
  return p.minutes >= timeToMinutes(rule.startTime) && p.minutes < timeToMinutes(rule.endTime);
}

/** Server-side price — the same formula the apps preview with, so the shown total is what's charged. */
async function quoteOne(ctx: AppContext, input: Omit<QuoteInput, "extraServices">): Promise<Quote> {
  const service = await ctx.db.query.services.findFirst({ where: eq(services.id, input.serviceId) });
  if (!service || !service.active) throw new AppError(400, "service_unavailable", "This service isn't available");

  const perUnit = service.pricingModel === "per_unit";
  const units = perUnit ? Math.max(1, Math.floor(input.units ?? 1)) : null;
  const cleaners = perUnit ? 1 : Math.floor(input.cleaners ?? 1);
  if (!perUnit && (cleaners < 1 || cleaners > service.maxCleaners)) throw new AppError(400, "invalid_cleaners", `1–${service.maxCleaners} cleaners`);

  const wantedAddonIds = [...new Set(input.addonIds ?? [])];
  const chosen = wantedAddonIds.length
    ? await ctx.db.select().from(addons).where(and(inArray(addons.id, wantedAddonIds), eq(addons.serviceId, service.id), eq(addons.active, true)))
    : [];
  if (chosen.length !== wantedAddonIds.length) throw new AppError(400, "invalid_addon", "One of the extras isn't available");

  let durationMin: number;
  if (perUnit) durationMin = Math.max(60, units! * (service.minutesPerUnit ?? 60));
  else {
    durationMin = Math.round(input.durationMin ?? service.minHours * 60);
    if (durationMin % 30 !== 0 || durationMin < service.minHours * 60 || durationMin > service.maxHours * 60) {
      throw new AppError(400, "invalid_hours", `${service.minHours}–${service.maxHours} hours, in half hours`);
    }
  }
  const bringSupplies = !perUnit && !!input.bringSupplies;

  // Time-of-day rules (off-peak −10 %, weekend +10 %…)
  const { startAt } = input;
  const rules = startAt
    ? (await ctx.db.select().from(timeRules).where(and(eq(timeRules.active, true), or(isNull(timeRules.serviceId), eq(timeRules.serviceId, service.id))))).filter((r) => ruleApplies(r, startAt, service.id))
    : [];
  const rateDiscountsBps: { label: string; bps: number }[] = rules.filter((r) => r.pctBps < 0).map((r) => ({ label: r.name, bps: -r.pctBps }));
  const rateSurchargesBps = rules.filter((r) => r.pctBps > 0).map((r) => ({ label: r.name, bps: r.pctBps }));

  // Subscription discount
  const plans = await getSetting(ctx, "plans");
  const freq = input.frequency ?? "once";
  const planBps = freq === "weekly" ? plans.weeklyBps : freq === "biweekly" ? plans.biweeklyBps : freq === "monthly" ? plans.monthlyBps : 0;
  const planLabel = { once: "", weekly: "Weekly", biweekly: "Every 2 weeks", monthly: "Monthly" }[freq];
  if (planBps > 0) rateDiscountsBps.unshift({ label: planLabel, bps: planBps });

  // Promo code
  let promotionId: string | null = null;
  let fixedDiscount = 0;
  if (input.promoCode) {
    const promo = await validatePromo(ctx, input.promoCode, { serviceId: service.id, customerId: input.customerId ?? null });
    promotionId = promo.id;
    // An affiliate code may only track who sent the customer, with no discount to list.
    if (promo.type === "percent") {
      if (promo.percentBps) rateDiscountsBps.push({ label: promo.code, bps: promo.percentBps });
    }
    else fixedDiscount += promo.amountFils ?? 0;
  }
  if (input.manualDiscountFils && input.manualDiscountFils > 0) fixedDiscount += input.manualDiscountFils;

  // Bigger homes cost more, for hourly home services.
  const size = !perUnit && service.category === "home" ? sizeFees(await getSetting(ctx, "sizePricing"), input) : [];

  const breakdown = calculatePrice({
    ratePerCleanerHour: perUnit ? service.rateFils * units! : service.rateFils,
    suppliesPerHour: service.suppliesPerHourFils,
    cleaners,
    durationMinutes: perUnit ? 60 : durationMin,
    bringSupplies,
    addons: [...chosen.map((a) => ({ id: a.id, price: a.priceFils })), ...size.map((f) => ({ id: f.id, price: f.price }))],
    rateDiscountsBps,
    rateSurchargesBps,
    fixedDiscount,
  });

  const hours = durationMin / 60;
  const name = service.nameEn;
  const lines: Quote["lines"] = [
    {
      label: perUnit ? `${name} (${units} × ${(service.rateFils / 100).toFixed(0)})` : `Cleaning (${cleaners} × ${hours} hrs × $${(service.rateFils / 100).toFixed(0)})`,
      amountFils: breakdown.cleaning,
      kind: "item",
    },
    ...breakdown.surcharges.map((s) => ({ label: s.label, amountFils: s.amount, kind: "surcharge" as const })),
    ...(breakdown.supplies ? [{ label: "Supplies", amountFils: breakdown.supplies, kind: "item" as const }] : []),
    ...chosen.map((a) => ({ label: a.nameEn, amountFils: a.priceFils, kind: "item" as const })),
    ...size.map((f) => ({ label: f.label, amountFils: f.price, kind: "item" as const })),
    ...breakdown.discounts.map((d) => ({ label: d.label, amountFils: d.amount, kind: "discount" as const })),
  ];

  const addonShare = chosen.reduce((s, a) => s + a.partnerShareFils, 0);
  const partnerPayPerCleanerFils = perUnit
    ? Math.round((breakdown.cleaning * service.partnerShareBps) / 10_000) + addonShare
    : Math.round((service.partnerPayFils * durationMin) / 60) + Math.round(addonShare / cleaners);

  const promoDiscountFils = -breakdown.discounts.filter((d) => d.label === input.promoCode?.toUpperCase() || d.label === "Promo").reduce((s, d) => s + d.amount, 0);

  return {
    service,
    addons: chosen,
    cleaners,
    durationMin,
    units,
    bringSupplies,
    breakdown,
    lines,
    subtotalFils: breakdown.subtotal,
    vatFils: breakdown.vat,
    totalFils: breakdown.total,
    partnerPayPerCleanerFils,
    promotionId,
    promoDiscountFils,
    extras: [],
  };
}

/** The most services one booking can hold (the catalog has eight). */
export const MAX_SERVICES_PER_BOOKING = 8;

/**
 * Prices a booking. With `extraServices` each extra service is priced like its own booking at the same time and
 * team size; the visit lasts as long as all of them together, the lines are labelled by service, and the totals add up.
 * A promo code applies to every service it is valid for; a manual or referral discount comes off the first service.
 */
export async function quote(ctx: AppContext, input: QuoteInput): Promise<Quote> {
  const { extraServices = [], ...base } = input;
  const main = await quoteOne(ctx, base);
  if (!extraServices.length) return main;

  const ids = [input.serviceId, ...extraServices.map((e) => e.serviceId)];
  if (new Set(ids).size !== ids.length) throw new AppError(400, "duplicate_service", "Each service can be picked once");
  if (ids.length > MAX_SERVICES_PER_BOOKING) throw new AppError(400, "too_many_services", `Pick up to ${MAX_SERVICES_PER_BOOKING} services`);

  const team = main.cleaners;
  const extras: Quote[] = [];
  for (const e of extraServices) {
    const one = { ...e, cleaners: e.cleaners ?? team, startAt: input.startAt, frequency: input.frequency, customerId: input.customerId };
    try {
      extras.push(await quoteOne(ctx, { ...one, promoCode: input.promoCode }));
    } catch (err) {
      // The code may not cover this service; price it without.
      if (!input.promoCode || !(err instanceof AppError)) throw err;
      extras.push(await quoteOne(ctx, { ...one, promoCode: null }));
    }
  }

  const parts = [main, ...extras];
  const lines = parts.flatMap((q) => q.lines.map((l) => ({ ...l, label: `${q.service.nameEn}: ${l.label}` })));
  // A per-unit service is done by one cleaner whatever the team size, so each team member earns a share of it.
  const payOf = (q: Quote) => (q.cleaners < team ? Math.round(q.partnerPayPerCleanerFils / team) : q.partnerPayPerCleanerFils);
  return {
    ...main,
    durationMin: parts.reduce((s, q) => s + q.durationMin, 0),
    addons: parts.flatMap((q) => q.addons),
    lines,
    subtotalFils: parts.reduce((s, q) => s + q.subtotalFils, 0),
    vatFils: parts.reduce((s, q) => s + q.vatFils, 0),
    totalFils: parts.reduce((s, q) => s + q.totalFils, 0),
    partnerPayPerCleanerFils: parts.reduce((s, q) => s + payOf(q), 0),
    promoDiscountFils: parts.reduce((s, q) => s + q.promoDiscountFils, 0),
    extras: extras.map((q) => ({
      service: q.service,
      units: q.units,
      durationMin: q.durationMin,
      bringSupplies: q.bringSupplies,
      subtotalFils: q.subtotalFils,
      partnerPayFils: payOf(q),
    })),
  };
}

export async function validatePromo(ctx: AppContext, rawCode: string, opts: { serviceId: string; customerId: string | null }) {
  const code = rawCode.trim().toUpperCase();
  const promo = await ctx.db.query.promotions.findFirst({ where: eq(promotions.code, code) });
  const now = ctx.now();
  if (!promo || !promo.active || (promo.validFrom && promo.validFrom > now) || (promo.validTo && promo.validTo < now)) {
    throw new AppError(400, "promo_invalid", "This code isn't valid");
  }
  if (promo.serviceId && promo.serviceId !== opts.serviceId) throw new AppError(400, "promo_not_for_service", "This code is for another service");
  if (promo.totalLimit != null && promo.usedCount >= promo.totalLimit) throw new AppError(400, "promo_used_up", "This code has been used up");
  if (opts.customerId) {
    const [used] = await ctx.db
      .select({ n: count() })
      .from(promotionRedemptions)
      .where(and(eq(promotionRedemptions.promotionId, promo.id), eq(promotionRedemptions.customerId, opts.customerId)));
    if ((used?.n ?? 0) >= promo.perCustomerLimit) throw new AppError(400, "promo_already_used", "You've already used this code");
    if (promo.firstBookingOnly) {
      const [prior] = await ctx.db
        .select({ n: count() })
        .from(bookings)
        .where(and(eq(bookings.customerId, opts.customerId), ne(bookings.status, "cancelled")));
      if ((prior?.n ?? 0) > 0) throw new AppError(400, "promo_first_booking_only", "This code is for your first booking");
    }
  }
  return promo;
}

/** Does this code take money off? (Affiliate codes may not.) Unknown codes count as yes: the quote rejects them. */
export async function codeGivesDiscount(ctx: AppContext, rawCode: string) {
  const promo = await ctx.db.query.promotions.findFirst({ where: eq(promotions.code, rawCode.trim().toUpperCase()) });
  return !promo || (promo.type === "percent" ? !!promo.percentBps : !!promo.amountFils);
}

/** Plain JSON for API responses. */
export function quoteToJson(q: Quote) {
  return {
    ...(q.extras.length
      ? {
          services: [
            { serviceId: q.service.id, nameEn: q.service.nameEn, nameEs: q.service.nameEs, units: q.units, durationMin: q.durationMin - q.extras.reduce((s, e) => s + e.durationMin, 0) },
            ...q.extras.map((e) => ({ serviceId: e.service.id, nameEn: e.service.nameEn, nameEs: e.service.nameEs, units: e.units, durationMin: e.durationMin })),
          ],
        }
      : {}),
    serviceId: q.service.id,
    cleaners: q.cleaners,
    durationMin: q.durationMin,
    units: q.units,
    bringSupplies: q.bringSupplies,
    addons: q.addons.map((a) => ({ id: a.id, nameEn: a.nameEn, nameEs: a.nameEs, priceFils: a.priceFils })),
    lines: q.lines,
    subtotalFils: q.subtotalFils,
    vatFils: q.vatFils,
    totalFils: q.totalFils,
    promotionId: q.promotionId,
  };
}
