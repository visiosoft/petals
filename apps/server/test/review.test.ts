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
