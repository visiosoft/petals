import { describe, expect, it } from "vitest";
import { calculatePrice } from "../src/pricing";
import { aed, formatAed } from "../src/money";

describe("calculatePrice", () => {
  it("matches the handoff formula: discounts on cleaning only, then 5% VAT", () => {
    const p = calculatePrice({
      ratePerCleanerHour: aed(45),
      suppliesPerHour: aed(10),
      cleaners: 2,
      durationMinutes: 180,
      bringSupplies: true,
      addons: [{ id: "fridge", price: aed(35) }],
      rateDiscountsBps: [{ label: "Weekly", bps: 1500 }],
    });
    expect(p.cleaning).toBe(270_00); // 45 × 2 × 3
    expect(p.discounts).toEqual([{ label: "Weekly", amount: -40_50 }]);
    expect(p.supplies).toBe(30_00);
    expect(p.addons).toBe(35_00);
    expect(p.subtotal).toBe(229_50 + 30_00 + 35_00);
    expect(p.vat).toBe(14_73); // 5% of 294.50 = 14.725 → 14.73
    expect(p.total).toBe(309_23);
  });

  it("stacks discounts one after another, not added together", () => {
    const p = calculatePrice({
      ratePerCleanerHour: aed(45), suppliesPerHour: 0, cleaners: 1, durationMinutes: 120,
      bringSupplies: false, addons: [],
      rateDiscountsBps: [{ label: "Weekly", bps: 1500 }, { label: "Midday", bps: 1000 }],
    });
    // 90 → −13.50 → 76.50 → −7.65 → 68.85
    expect(p.subtotal).toBe(68_85);
  });

  it("handles half hours exactly and never lets a fixed promo go below zero", () => {
    const p = calculatePrice({
      ratePerCleanerHour: aed(45), suppliesPerHour: aed(10), cleaners: 1, durationMinutes: 150,
      bringSupplies: false, addons: [], rateDiscountsBps: [], fixedDiscount: aed(500),
    });
    expect(p.cleaning).toBe(112_50);
    expect(p.subtotal).toBe(0);
    expect(p.total).toBe(0);
  });

  it("applies surcharges before discounts", () => {
    const p = calculatePrice({
      ratePerCleanerHour: aed(45), suppliesPerHour: 0, cleaners: 1, durationMinutes: 120,
      bringSupplies: false, addons: [], rateDiscountsBps: [{ label: "Weekly", bps: 1000 }],
      rateSurchargesBps: [{ label: "Weekend peak", bps: 1000 }],
    });
    expect(p.surcharges[0]!.amount).toBe(9_00);
    expect(p.subtotal).toBe(89_10); // 99 − 9.90
  });

  it("rejects bad input", () => {
    const base = { ratePerCleanerHour: 1, suppliesPerHour: 0, bringSupplies: false, addons: [], rateDiscountsBps: [] };
    expect(() => calculatePrice({ ...base, cleaners: 0, durationMinutes: 60 })).toThrow();
    expect(() => calculatePrice({ ...base, cleaners: 1, durationMinutes: 0 })).toThrow();
  });
});

describe("formatAed", () => {
  it("formats dirhams in English and Spanish, dropping .00", () => {
    expect(formatAed(309_23)).toBe("AED 309.23");
    expect(formatAed(45_00)).toBe("AED 45");
    expect(formatAed(1_250_00)).toBe("AED 1,250");
    expect(formatAed(309_23, "es")).toBe("309,23 AED");
  });
});
