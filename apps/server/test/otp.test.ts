import { describe, expect, it } from "vitest";
import request from "supertest";
import { createTestApp } from "./helpers";
import { SmsSendError, type SmsProvider } from "../src/sms";

describe("email fallback when texting fails", () => {
  it("emails the code when SMS fails and the person gave an email, and remembers it on the new account", async () => {
    const sms: SmsProvider = { name: "broken", send: async () => { throw new SmsSendError("down"); } };
    const sent: { to: string; text: string }[] = [];
    const mail = { enabled: true, send: async (m: { to: string; subject: string; text: string }) => void sent.push(m) };
    const t = await createTestApp({ sms, mail });
    const res = await request(t.app)
      .post("/v1/auth/otp/request")
      .send({ phone: "+13105559911", role: "customer", locale: "en", email: "sara@example.com" })
      .expect(200);
    expect(res.body).toMatchObject({ sent: true, channel: "email" });
    expect(sent).toHaveLength(1);
    expect(sent[0]!.to).toBe("sara@example.com");
    const code = sent[0]!.text.match(/\d{6}/)![0];
    const verify = await request(t.app).post("/v1/auth/otp/verify").send({ phone: "+13105559911", role: "customer", code }).expect(200);
    expect(verify.body.user.email).toBe("sara@example.com");
    await t.handle.close();
  });

  it("still fails when SMS is down and there's no email to fall back to", async () => {
    const sms: SmsProvider = { name: "broken", send: async () => { throw new SmsSendError("down"); } };
    const t = await createTestApp({ sms, mail: { enabled: true, send: async () => {} } });
    const res = await request(t.app).post("/v1/auth/otp/request").send({ phone: "+13105559922", role: "customer", locale: "en" });
    expect(res.status).toBe(502);
    expect(res.body.error.code).toBe("sms_failed");
    await t.handle.close();
  });
});
