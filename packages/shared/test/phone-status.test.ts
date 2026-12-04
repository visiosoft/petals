import { describe, expect, it } from "vitest";
import { formatPhone, isUsNumber, maskPhone, normalizePhone } from "../src/phone";
import { canTransition, nextStatuses, JOB_STATUSES, STATUS_BADGE } from "../src/status";
import { adminCan } from "../src/roles";
import { t, pickLocale } from "@petals/i18n";
import { otpRequestSchema } from "../src/schemas/auth";

describe("phone", () => {
  it.each([
    ["(310) 555-0123", "+13105550123"],
    ["310.555.0123", "+13105550123"],
    ["1 310 555 0123", "+13105550123"],
    ["+1 (310) 555-0123", "+13105550123"],
    ["+44 7700 900123", "+447700900123"],
  ])("normalizes %s", (input, expected) => expect(normalizePhone(input)).toBe(expected));

  it("rejects junk", () => {
    expect(normalizePhone("abc")).toBeNull();
    expect(normalizePhone("123")).toBeNull();
  });

  it("knows US numbers and formats / masks them", () => {
    expect(isUsNumber("+13105550123")).toBe(true);
    expect(normalizePhone("050 123 4567")).toBeNull(); // not a US area code
    expect(formatPhone("+13105550123")).toBe("+1 (310) 555-0123");
    expect(maskPhone("+13105550123")).toBe("+1310•••0123");
  });

  it("schema normalizes phone", () => {
    expect(otpRequestSchema.parse({ phone: "(310) 555-0123", role: "customer" })).toEqual({
      phone: "+13105550123", role: "customer", locale: "en",
    });
    expect(otpRequestSchema.safeParse({ phone: "3105550123", role: "customer", locale: "ar" }).success).toBe(false);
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
    expect(pickLocale("ar")).toBe("en");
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
