import { describe, expect, it } from "vitest";
import { formatPhone, isUaeMobile, maskPhone, normalizePhone } from "../src/phone";
import { canTransition, nextStatuses, JOB_STATUSES, STATUS_BADGE } from "../src/status";
import { adminCan } from "../src/roles";
import { t, pickLocale } from "@petals/i18n";
import { otpRequestSchema } from "../src/schemas/auth";

describe("phone", () => {
  it.each([
    ["050 123 4567", "+971501234567"],
    ["501234567", "+971501234567"],
    ["+971 50 123 4567", "+971501234567"],
    ["00971501234567", "+971501234567"],
    ["+44 7700 900123", "+447700900123"],
  ])("normalizes %s", (input, expected) => expect(normalizePhone(input)).toBe(expected));

  it("rejects junk", () => {
    expect(normalizePhone("abc")).toBeNull();
    expect(normalizePhone("123")).toBeNull();
  });

  it("knows UAE mobiles and formats / masks them", () => {
    expect(isUaeMobile("+971501234567")).toBe(true);
    expect(isUaeMobile("+97141234567")).toBe(false); // landline
    expect(formatPhone("+971501234567")).toBe("+971 50 123 4567");
    expect(maskPhone("+971501234567")).toBe("+97150•••4567");
  });

  it("schema normalizes phone", () => {
    expect(otpRequestSchema.parse({ phone: "050 123 4567", role: "customer" })).toEqual({
      phone: "+971501234567", role: "customer", locale: "en",
    });
    expect(otpRequestSchema.safeParse({ phone: "0501234567", role: "customer", locale: "ar" }).success).toBe(false);
    expect(otpRequestSchema.safeParse({ phone: "nope", role: "customer" }).success).toBe(false);
  });
});

describe("job status machine", () => {
  it("follows the happy path with the right actors", () => {
    expect(canTransition("requested", "confirmed", "system")).toBe(true);
    expect(canTransition("requested", "confirmed", "customer")).toBe(false); // must pay
    expect(canTransition("partner_assigned", "on_the_way", "partner")).toBe(true);
    expect(canTransition("completed", "closed", "system")).toBe(true);
    expect(canTransition("closed", "disputed", "customer")).toBe(false);
  });

  it("lists next steps per actor", () => {
    expect(nextStatuses("completed", "customer").sort()).toEqual(["closed", "disputed"]);
    expect(nextStatuses("cancelled", "admin")).toEqual([]);
  });

  it("has a badge and an English + Spanish label for every status", () => {
    for (const s of JOB_STATUSES) {
      expect(STATUS_BADGE[s].bg).toMatch(/^#/);
      expect(t("en", `status.${s}`)).not.toBe(t("es", `status.${s}`));
    }
  });
});

describe("i18n", () => {
  it("picks Spanish from device languages, English otherwise", () => {
    expect(pickLocale("es-MX")).toBe("es");
    expect(pickLocale("es")).toBe("es");
    expect(pickLocale("ar-AE")).toBe("en");
    expect(pickLocale(null)).toBe("en");
  });

  it("fills placeholders", () => {
    expect(t("es", "auth.otp.resendIn", { seconds: 42 })).toBe("Reenviar código en 42 s");
  });
});

describe("admin permissions", () => {
  it("defaults mark-as-paid to finance and super admin", () => {
    expect(adminCan("finance", "payments.mark_paid")).toBe(true);
    expect(adminCan("ops", "payments.mark_paid")).toBe(false);
  });
});
