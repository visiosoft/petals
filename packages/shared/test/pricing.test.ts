import { describe, expect, it } from "vitest";
import { calculatePrice } from "../src/pricing";
import { formatUsd, usd } from "../src/money";

describe("calculatePrice", () => {
  it("matches the handoff formula: discounts on cleaning only, and no sales tax", () => {
    const p = calculatePrice({
      ratePerCleanerHour: usd(45),
      suppliesPerHour: usd(10),
      cleaners: 2,
      durationMinutes: 180,
      bringSupplies: true,
      addons: [{ id: "fridge", price: usd(35) }],
      rateDiscountsBps: [{ label: "Weekly", bps: 1500 }],
    });
    expect(p.cleaning).toBe(270_00); // 45 × 2 × 3
    expect(p.discounts).toEqual([{ label: "Weekly", amount: -40_50 }]);
    expect(p.supplies).toBe(30_00);
    expect(p.addons).toBe(35_00);
    expect(p.subtotal).toBe(229_50 + 30_00 + 35_00);
    expect(p.vat).toBe(0);
    expect(p.total).toBe(294_50);
  });

  it("stacks discounts one after another, not added together", () => {
    const p = calculatePrice({
      ratePerCleanerHour: usd(45), suppliesPerHour: 0, cleaners: 1, durationMinutes: 120,
      bringSupplies: false, addons: [],
      rateDiscountsBps: [{ label: "Weekly", bps: 1500 }, { label: "Midday", bps: 1000 }],
    });
    // 90 → −13.50 → 76.50 → −7.65 → 68.85
    expect(p.subtotal).toBe(68_85);
  });

  it("handles half hours exactly and never lets a fixed promo go below zero", () => {
    const p = calculatePrice({
      ratePerCleanerHour: usd(45), suppliesPerHour: usd(10), cleaners: 1, durationMinutes: 150,
      bringSupplies: false, addons: [], rateDiscountsBps: [], fixedDiscount: usd(500),
    });
    expect(p.cleaning).toBe(112_50);
    expect(p.subtotal).toBe(0);
    expect(p.total).toBe(0);
  });

  it("applies surcharges before discounts", () => {
    const p = calculatePrice({
      ratePerCleanerHour: usd(45), suppliesPerHour: 0, cleaners: 1, durationMinutes: 120,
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

describe("formatUsd", () => {
  it("formats dollars in English and Spanish, dropping .00", () => {
    expect(formatUsd(309_23)).toBe("$309.23");
    expect(formatUsd(45_00)).toBe("$45");
    expect(formatUsd(1_250_00)).toBe("$1,250");
    expect(formatUsd(-20_00)).toBe("-$20");
    expect(formatUsd(1_309_23, "es")).toBe("$1,309.23");
  });
});
