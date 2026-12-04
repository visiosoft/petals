import { describe, expect, it } from "vitest";
import { isValidAccountNumber, isValidRoutingNumber } from "../src/bank";
import { fromLocal, localParts } from "../src/time";

describe("California time", () => {
  it.each([
    ["2026-01-15", "10:00", "2026-01-15T18:00:00.000Z"], // standard time, UTC−8
    ["2026-07-15", "10:00", "2026-07-15T17:00:00.000Z"], // daylight time, UTC−7
    ["2026-03-08", "00:00", "2026-03-08T08:00:00.000Z"], // day the clocks go forward
    ["2026-03-08", "10:00", "2026-03-08T17:00:00.000Z"],
    ["2026-11-01", "00:00", "2026-11-01T07:00:00.000Z"], // day the clocks go back
    ["2026-11-01", "10:00", "2026-11-01T18:00:00.000Z"],
  ])("%s %s", (date, time, utc) => {
    expect(fromLocal(date, time).toISOString()).toBe(utc);
    expect(localParts(new Date(utc))).toMatchObject({ date, time });
  });

  it("knows the local day and weekday", () => {
    expect(localParts(new Date("2026-12-01T07:30:00Z"))).toMatchObject({ date: "2026-11-30", time: "23:30", dow: 1, minutes: 1410 });
  });
});

describe("US bank details", () => {
  it("checks the routing number checksum", () => {
    expect(isValidRoutingNumber("121000358")).toBe(true);
    expect(isValidRoutingNumber("121000359")).toBe(false);
    expect(isValidRoutingNumber("12100035")).toBe(false);
  });

  it("accepts 4 to 17 digit account numbers", () => {
    expect(isValidAccountNumber("0001 2345 6789")).toBe(true);
    expect(isValidAccountNumber("123")).toBe(false);
    expect(isValidAccountNumber("12ab5678")).toBe(false);
  });
});
