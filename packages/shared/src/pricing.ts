import { percentOf, VAT_RATE_BPS, type Fils } from "./money";

/**
 * Price formula (handoff §6, still to be confirmed by the business):
 *   rate × cleaners × hours + supplies × hours + add-ons − discounts,
 *   then tax (VAT_RATE_BPS, currently none) on the discounted total.
 * Discounts (subscription, off-peak, promo %) apply to the cleaning rate only.
 * The same function runs on the phone (preview), in admin (phone booking)
 * and on the server (the amount actually charged).
 */
export interface PriceInput {
  ratePerCleanerHour: Fils;
  suppliesPerHour: Fils;
  cleaners: number;
  /** Duration in minutes, so half hours are exact. */
  durationMinutes: number;
  bringSupplies: boolean;
  addons: { id: string; price: Fils }[];
  /** Percentage discounts on the cleaning rate, in basis points (1000 = 10 %). Applied one after another. */
  rateDiscountsBps: { label: string; bps: number }[];
  /** Surcharges on the cleaning rate in basis points (e.g. weekend peak +10 % = 1000). */
  rateSurchargesBps?: { label: string; bps: number }[];
  /** Fixed-amount promo discount, applied after percentage discounts, never below zero. */
  fixedDiscount?: Fils;
}

export interface PriceLine {
  label: string;
  amount: Fils;
}

export interface PriceBreakdown {
  cleaning: Fils;
  surcharges: PriceLine[];
  supplies: Fils;
  addons: Fils;
  discounts: PriceLine[];
  subtotal: Fils;
  vat: Fils;
  total: Fils;
}

export function calculatePrice(input: PriceInput): PriceBreakdown {
  if (input.cleaners < 1 || !Number.isInteger(input.cleaners)) throw new Error("cleaners must be a positive integer");
  if (input.durationMinutes <= 0 || !Number.isInteger(input.durationMinutes)) throw new Error("durationMinutes must be a positive integer");

  const cleaning = Math.round((input.ratePerCleanerHour * input.cleaners * input.durationMinutes) / 60);

  const surcharges: PriceLine[] = (input.rateSurchargesBps ?? []).map((s) => ({
    label: s.label,
    amount: percentOf(cleaning, s.bps),
  }));
  const cleaningWithSurcharges = cleaning + surcharges.reduce((sum, s) => sum + s.amount, 0);

  const supplies = input.bringSupplies ? Math.round((input.suppliesPerHour * input.durationMinutes) / 60) : 0;
  const addons = input.addons.reduce((sum, a) => sum + a.price, 0);

  const discounts: PriceLine[] = [];
  let discountable = cleaningWithSurcharges;
  for (const d of input.rateDiscountsBps) {
    const amount = percentOf(discountable, d.bps);
    discounts.push({ label: d.label, amount: -amount });
    discountable -= amount;
  }

  let subtotal = discountable + supplies + addons;
  if (input.fixedDiscount && input.fixedDiscount > 0) {
    const amount = Math.min(input.fixedDiscount, subtotal);
    discounts.push({ label: "Promo", amount: -amount });
    subtotal -= amount;
  }

  const vat = percentOf(subtotal, VAT_RATE_BPS);
  return { cleaning, surcharges, supplies, addons, discounts, subtotal, vat, total: subtotal + vat };
}
