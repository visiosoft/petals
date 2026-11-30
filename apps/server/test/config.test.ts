import { describe, expect, it } from "vitest";
import { loadConfig } from "../src/config";

describe("loadConfig", () => {
  it("treats empty values from .env.example as not set", () => {
    const config = loadConfig({ NODE_ENV: "development", JWT_ACCESS_SECRET: "", OTP_PEPPER: "", DATA_ENCRYPTION_KEY: "", DATABASE_URL: "", QUO_API_KEY: "" });
    expect(config.databaseUrl).toBeUndefined();
    expect(config.jwtAccessSecret.length).toBeGreaterThanOrEqual(32);
    expect(config.sms.provider).toBe("console");
  });

  it("requires real secrets, a database and Quo in production", () => {
    expect(() => loadConfig({ NODE_ENV: "production", JWT_ACCESS_SECRET: "" })).toThrow(/JWT_ACCESS_SECRET.*OTP_PEPPER.*DATA_ENCRYPTION_KEY.*DATABASE_URL/);
  });

  it("requires the Quo key and number when SMS_PROVIDER=quo", () => {
    expect(() => loadConfig({ NODE_ENV: "development", SMS_PROVIDER: "quo" })).toThrow(/QUO_API_KEY, QUO_FROM/);
  });
});
