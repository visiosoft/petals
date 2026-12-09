import { describe, expect, it } from "vitest";
import request from "supertest";
import { loadConfig } from "../src/config";
import { ConsoleSmsProvider } from "../src/sms";
import { createTestApp } from "./helpers";

const phone = "+12135550142";

describe("store reviewer sign-in", () => {
  it("accepts the fixed code without texting, and approves the cleaner with no work", async () => {
    const sms = new ConsoleSmsProvider();
    const t = await createTestApp({ sms, env: { REVIEW_PHONE: phone, REVIEW_CODE: "246810" } });
    const post = (path: string, body: object) => request(t.app).post(path).send(body);
    await post("/v1/auth/otp/request", { phone, role: "partner", locale: "en" }).expect(200);
    expect(sms.sent).toHaveLength(0);
    await post("/v1/auth/otp/verify", { phone, role: "partner", code: "111111" }).expect(400);
    const res = await post("/v1/auth/otp/verify", { phone, role: "partner", code: "246810" }).expect(200);
    expect(res.body.user.status).toBe("active");
    const profile = (await t.ctx.db.query.partnerProfiles.findFirst())!;
    expect(profile).toMatchObject({ applicationStatus: "approved", skills: [], zoneIds: [] });
    await t.handle.close();
  });

  it("refuses a real-looking number", () => {
    expect(() => loadConfig({ NODE_ENV: "test", REVIEW_PHONE: "+13105551234", REVIEW_CODE: "246810" })).toThrow();
  });
});

describe("extra test phones", () => {
  it("gives a free pass only to the listed fake numbers, for either role", async () => {
    const sms = new ConsoleSmsProvider();
    const t = await createTestApp({ sms, env: { TEST_PHONES: "+13105550177:112233,+13105550188:445566" } });
    const post = (path: string, body: object) => request(t.app).post(path).send(body);
    await post("/v1/auth/otp/request", { phone: "+13105550177", role: "customer", locale: "en" }).expect(200);
    expect(sms.sent).toHaveLength(0);
    await post("/v1/auth/otp/verify", { phone: "+13105550177", role: "customer", code: "112233" }).expect(200);
    await post("/v1/auth/otp/request", { phone: "+13105550199", role: "customer", locale: "en" }).expect(200);
    expect(sms.sent).toHaveLength(1); // a number not on the list still gets a real text
    await t.handle.close();
  });

  it("rejects a real-looking number in the list, and refuses to run with any in production", () => {
    expect(() => loadConfig({ NODE_ENV: "test", TEST_PHONES: "+13105551234:112233" })).toThrow(/TEST_PHONES/);
    expect(() =>
      loadConfig({
        NODE_ENV: "production", TEST_PHONES: "+13105550177:112233", DATABASE_URL: "postgres://x", JWT_ACCESS_SECRET: "x".repeat(32), OTP_PEPPER: "x".repeat(32),
        DATA_ENCRYPTION_KEY: Buffer.alloc(32).toString("base64"), PUBLIC_URL: "https://x.example", STRIPE_SECRET_KEY: "sk", STRIPE_WEBHOOK_SECRET: "wh", SMS_PROVIDER: "quo", QUO_API_KEY: "k", QUO_FROM: "+1",
      }),
    ).toThrow(/testing only/);
  });
});
