import { eq } from "drizzle-orm";
import { z } from "zod";
import type { AppContext } from "../../context";
import { settings } from "../../db/schema";

/**
 * Business rules editable in Admin › Settings. Defaults are the values shown in
 * the designs (handoff §6) — still to be confirmed by the business.
 */
export const settingsSchemas = {
  cancellation: z.object({
    freeHoursBefore: z.number().int().min(0),
    lateFeeFils: z.number().int().min(0), // within freeHoursBefore
    onTheWayPercentBps: z.number().int().min(0).max(10_000), // once the partner is on the way
    partnerLateMinutes: z.number().int().min(1), // partner this late → free cancel + credit
    partnerLateCreditFils: z.number().int().min(0),
  }),
  dispatch: z.object({
    autoAssign: z.boolean(),
    offerTimeoutSeconds: z.number().int().min(10).max(600),
    maxKm: z.number().min(1).max(100),
    assignHoursBefore: z.number().int().min(1).max(168),
    maxOffers: z.number().int().min(1).max(20),
    weights: z.object({ distance: z.number(), rating: z.number(), availability: z.number(), favourite: z.number() }),
  }),
  plans: z.object({ weeklyBps: z.number().int(), biweeklyBps: z.number().int(), monthlyBps: z.number().int() }),
  /** Extra charge for bigger homes (hourly home services). Zero fees = size doesn't change the price. */
  sizePricing: z.object({
    includedBathrooms: z.number().int().min(0).max(20),
    extraBathroomFils: z.number().int().min(0),
    includedSqft: z.number().int().min(0).max(100_000),
    stepSqft: z.number().int().min(100).max(10_000),
    stepFils: z.number().int().min(0),
  }),
  slots: z.object({ firstStart: z.string().regex(/^\d\d:\d\d$/), lastStart: z.string().regex(/^\d\d:\d\d$/), stepMinutes: z.number().int().min(30) }),
  booking: z.object({
    unpaidHoldMinutes: z.number().int().min(5),
    autoCloseHours: z.number().int().min(1),
    checkInRadiusM: z.number().int().min(10),
    minLeadHours: z.number().int().min(0),
  }),
  referral: z.object({ friendDiscountFils: z.number().int(), referrerCreditFils: z.number().int(), bonusAfter: z.number().int() }),
  partnerPay: z.object({ lateDeductionFils: z.number().int(), lateGraceMinutes: z.number().int() }),
  company: z.object({ name: z.string(), trn: z.string(), address: z.string(), supportPhone: z.string() }),
  /** Reviews shown in the customer app. Only real ones: the Google figures must match the business profile. */
  trust: z.object({
    googleRating: z.number().min(0).max(5), // 0 = not shown
    googleReviewCount: z.number().int().min(0),
    googleReviewsUrl: z.union([z.literal(""), z.string().url().startsWith("https://")]),
    testimonials: z.array(z.object({ name: z.string().trim().min(1).max(40), area: z.string().trim().max(40), text: z.string().trim().min(10).max(280) })).max(6),
  }),
} as const;

export type SettingsKey = keyof typeof settingsSchemas;
export type Settings<K extends SettingsKey> = z.infer<(typeof settingsSchemas)[K]>;

export const SETTINGS_DEFAULTS: { [K in SettingsKey]: Settings<K> } = {
  cancellation: { freeHoursBefore: 24, lateFeeFils: 20_00, onTheWayPercentBps: 5000, partnerLateMinutes: 30, partnerLateCreditFils: 15_00 },
  dispatch: {
    autoAssign: true,
    offerTimeoutSeconds: 30,
    maxKm: 25,
    assignHoursBefore: 24,
    maxOffers: 5,
    weights: { distance: 40, rating: 30, availability: 20, favourite: 10 },
  },
  sizePricing: { includedBathrooms: 2, extraBathroomFils: 0, includedSqft: 1500, stepSqft: 500, stepFils: 0 },
  plans: { weeklyBps: 1500, biweeklyBps: 1000, monthlyBps: 500 },
  slots: { firstStart: "08:00", lastStart: "18:00", stepMinutes: 120 },
  booking: { unpaidHoldMinutes: 15, autoCloseHours: 24, checkInRadiusM: 150, minLeadHours: 2 },
  referral: { friendDiscountFils: 25_00, referrerCreditFils: 25_00, bonusAfter: 5 },
  partnerPay: { lateDeductionFils: 15_00, lateGraceMinutes: 15 },
  company: { name: "Petals Cleaning", trn: "", address: "Los Angeles, CA", supportPhone: "" },
  trust: { googleRating: 0, googleReviewCount: 0, googleReviewsUrl: "", testimonials: [] },
};

export async function getSetting<K extends SettingsKey>(ctx: AppContext, key: K): Promise<Settings<K>> {
  const row = await ctx.db.query.settings.findFirst({ where: eq(settings.key, key) });
  if (!row) return SETTINGS_DEFAULTS[key];
  const parsed = settingsSchemas[key].safeParse({ ...SETTINGS_DEFAULTS[key], ...(row.value as object) });
  return (parsed.success ? parsed.data : SETTINGS_DEFAULTS[key]) as Settings<K>;
}

export async function setSetting<K extends SettingsKey>(ctx: AppContext, key: K, value: unknown, actorId: string): Promise<Settings<K>> {
  const parsed = settingsSchemas[key].parse(value) as Settings<K>;
  await ctx.db
    .insert(settings)
    .values({ key, value: parsed, updatedBy: actorId, updatedAt: ctx.now() })
    .onConflictDoUpdate({ target: settings.key, set: { value: parsed, updatedBy: actorId, updatedAt: ctx.now() } });
  return parsed;
}

export async function getAllSettings(ctx: AppContext) {
  const keys = Object.keys(settingsSchemas) as SettingsKey[];
  const entries = await Promise.all(keys.map(async (k) => [k, await getSetting(ctx, k)] as const));
  return Object.fromEntries(entries) as { [K in SettingsKey]: Settings<K> };
}
