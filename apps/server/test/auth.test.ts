import { afterEach, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { createTestApp, lastCode } from "./helpers";
import { createAdmin, resetAdmin } from "../src/modules/auth/admin.service";
import { totp } from "../src/lib/totp";
import { QuoSmsProvider, type SmsProvider } from "../src/sms";

type TestApp = Awaited<ReturnType<typeof createTestApp>>;
let t: TestApp;
beforeEach(async () => {
  t = await createTestApp();
});
afterEach(async () => {
  await t.handle.close();
});

const PHONE = "+13105550123";

interface SessionBody {
  user: { id: string; isNew: boolean; status: string; role: string; phone: string };
  tokens: { accessToken: string; refreshToken: string };
}

const requestCode = (role: "customer" | "partner" = "customer", phone = PHONE) =>
  request(t.app).post("/v1/auth/otp/request").send({ phone, role });
const verifyCode = (code: string, role: "customer" | "partner" = "customer") =>
  request(t.app).post("/v1/auth/otp/verify").send({ phone: PHONE, role, code });

async function signIn(role: "customer" | "partner" = "customer"): Promise<SessionBody> {
  await requestCode(role, "(310) 555-0123").expect(200);
  const res = await verifyCode(lastCode(t.ctx.sms), role).expect(200);
  return res.body as SessionBody;
}

describe("health", () => {
  it("reports db and sms", async () => {
    const res = await request(t.app).get("/health").expect(200);
    expect(res.body).toEqual({ ok: true, db: "pglite", sms: "console", payments: "dev" });
  });
});

describe("phone + OTP sign-in", () => {
  it("sends a code, creates the account, and returns tokens", async () => {
    const res = await requestCode("customer", "(310) 555-0123").expect(200);
    expect(res.body).toMatchObject({ sent: true, expiresInSeconds: 300, resendInSeconds: 60 });
    expect(res.body.devCode).toMatch(/^\d{6}$/); // console provider outside production shows the code

    const session = (await verifyCode(lastCode(t.ctx.sms)).expect(200)).body as SessionBody;
    expect(session.user).toMatchObject({ role: "customer", phone: PHONE, status: "active", isNew: true });

    const me = await request(t.app).get("/v1/me").set("Authorization", `Bearer ${session.tokens.accessToken}`).expect(200);
    expect(me.body.user.id).toBe(session.user.id);
  });

  it("new partners start as pending; the same phone can also be a customer", async () => {
    const partner = await signIn("partner");
    expect(partner.user).toMatchObject({ role: "partner", status: "pending", isNew: true });
    t.advance(61);
    const customer = await signIn("customer");
    expect(customer.user.id).not.toBe(partner.user.id);
  });

  it("texts the code in Spanish when asked", async () => {
    await request(t.app).post("/v1/auth/otp/request").send({ phone: PHONE, role: "customer", locale: "es" }).expect(200);
    const sent = (t.ctx.sms as unknown as { sent: { body: string }[] }).sent;
    expect(sent[sent.length - 1]!.body).toMatch(/^Tu código de Petals es \d{6}\./);
  });

  it("rejects unsupported languages", async () => {
    await request(t.app).post("/v1/auth/otp/request").send({ phone: PHONE, role: "customer", locale: "ar" }).expect(400);
  });

  it("saves the sign-in language on new accounts", async () => {
    await requestCode().expect(200);
    const res = await request(t.app)
      .post("/v1/auth/otp/verify")
      .send({ phone: PHONE, role: "customer", code: lastCode(t.ctx.sms), locale: "es" })
      .expect(200);
    expect(res.body.user.locale).toBe("es");
  });

  it("a returning user is not new", async () => {
    await signIn();
    t.advance(61);
    expect((await signIn()).user.isNew).toBe(false);
  });

  it("rejects invalid phones with a translatable code", async () => {
    const res = await requestCode("customer", "12").expect(400);
    expect(res.body.error.code).toBe("invalid_phone");
  });

  it("enforces the resend wait and the hourly limit", async () => {
    await requestCode().expect(200);
    const res = await requestCode().expect(429);
    expect(res.body.error).toMatchObject({ code: "rate_limited", retryAfterSeconds: 60 });
    for (let i = 0; i < 4; i++) {
      t.advance(61);
      await requestCode().expect(200);
    }
    t.advance(61);
    await requestCode().expect(429);
  });

  it("counts wrong codes, and the 5th kills the code", async () => {
    await requestCode().expect(200);
    const good = lastCode(t.ctx.sms);
    const bad = good === "000000" ? "111111" : "000000";
    for (let i = 0; i < 4; i++) {
      const r = await verifyCode(bad).expect(400);
      expect(r.body.error.code).toBe("otp_invalid");
    }
    await verifyCode(bad).expect(429);
    await verifyCode(good).expect(400); // even the right code no longer works
  });

  it("codes expire after 5 minutes and work only once", async () => {
    await requestCode().expect(200);
    const code = lastCode(t.ctx.sms);
    t.advance(301);
    expect((await verifyCode(code).expect(400)).body.error.code).toBe("otp_expired");

    await requestCode().expect(200);
    const fresh = lastCode(t.ctx.sms);
    await verifyCode(fresh).expect(200);
    await verifyCode(fresh).expect(400);
  });

  it("asking for a new code cancels the old one", async () => {
    await requestCode().expect(200);
    const first = lastCode(t.ctx.sms);
    t.advance(61);
    await requestCode().expect(200);
    const second = lastCode(t.ctx.sms);
    if (first !== second) await verifyCode(first).expect(400);
    await verifyCode(second).expect(200);
  });

  it("a failed SMS returns sms_failed and doesn't count toward the limits", async () => {
    let fail = true;
    const flaky: SmsProvider = {
      name: "quo",
      send: async () => {
        if (fail) throw new Error("boom");
        return {};
      },
    };
    const t2 = await createTestApp({ sms: flaky });
    const res = await request(t2.app).post("/v1/auth/otp/request").send({ phone: PHONE, role: "customer" }).expect(502);
    expect(res.body.error.code).toBe("sms_failed");
    fail = false;
    await request(t2.app).post("/v1/auth/otp/request").send({ phone: PHONE, role: "customer" }).expect(200); // no resend wait
    await t2.handle.close();
  });
});

describe("refresh tokens", () => {
  const refresh = (refreshToken: string) => request(t.app).post("/v1/auth/refresh").send({ refreshToken });
  const rotate = async (token: string) => ((await refresh(token).expect(200)).body as SessionBody).tokens.refreshToken;

  it("rotate, and reusing an old token revokes the whole sign-in", async () => {
    const first = (await signIn()).tokens.refreshToken;
    const second = await rotate(first);
    expect(second).not.toBe(first);

    t.advance(11);
    await refresh(first).expect(401);
    await refresh(second).expect(401);
  });

  it("accepts a just-spent token again when its replacement was never used", async () => {
    const first = (await signIn()).tokens.refreshToken;
    await rotate(first); // the response is lost, e.g. the page was reloaded
    t.advance(5);
    await rotate(first); // lost again
    t.advance(5);
    const third = await rotate(first);
    await rotate(third);
  });

  it("measures the 10 seconds from the first use, however often it is retried", async () => {
    const first = (await signIn()).tokens.refreshToken;
    await rotate(first);
    t.advance(9);
    const latest = await rotate(first);
    t.advance(2);
    await refresh(first).expect(401);
    await refresh(latest).expect(401);
  });

  it("treats a spent token as stolen once its replacement has been used, even within the window", async () => {
    const first = (await signIn()).tokens.refreshToken;
    const third = await rotate(await rotate(first));
    await refresh(first).expect(401);
    await refresh(third).expect(401);
  });

  it("ends the sign-in when a replacement cancelled by a retry shows up", async () => {
    const first = (await signIn()).tokens.refreshToken;
    const cancelled = await rotate(first);
    const retried = await rotate(first);
    await refresh(cancelled).expect(401);
    await refresh(retried).expect(401);
  });

  it("leaves only one usable token when the same one is sent twice at once", async () => {
    const first = (await signIn()).tokens.refreshToken;
    const results = await Promise.all([refresh(first), refresh(first)]);
    expect(results.some((r) => r.status === 200)).toBe(true);
    const rows = await t.ctx.db.query.refreshTokens.findMany();
    expect(rows.filter((r) => !r.revokedAt)).toHaveLength(1);
  });

  it("logout revokes", async () => {
    const { tokens } = await signIn();
    await request(t.app).post("/v1/auth/logout").send({ refreshToken: tokens.refreshToken }).expect(204);
    await refresh(tokens.refreshToken).expect(401);
  });

  it("logout also ends the retry window", async () => {
    const first = (await signIn()).tokens.refreshToken;
    const second = await rotate(first);
    await request(t.app).post("/v1/auth/logout").send({ refreshToken: second }).expect(204);
    await refresh(first).expect(401);
  });

  it("access tokens expire after 15 minutes", async () => {
    const { tokens } = await signIn();
    t.advance(901);
    await request(t.app).get("/v1/me").set("Authorization", `Bearer ${tokens.accessToken}`).expect(401);
  });

  it("updates name and language", async () => {
    const { tokens } = await signIn();
    const res = await request(t.app)
      .patch("/v1/me")
      .set("Authorization", `Bearer ${tokens.accessToken}`)
      .send({ name: "James", locale: "es" })
      .expect(200);
    expect(res.body.user).toMatchObject({ name: "James", locale: "es" });
  });
});

describe("admin sign-in with 2FA", () => {
  const EMAIL = "dana@petals.test";
  const PASSWORD = "a-long-test-password";

  beforeEach(async () => {
    await createAdmin(t.ctx, { email: EMAIL, name: "Dana", password: PASSWORD, adminRole: "super_admin" });
  });

  it("first sign-in sets up the authenticator, then uses it", async () => {
    const step1 = await request(t.app).post("/v1/admin/auth/login").send({ email: EMAIL, password: PASSWORD }).expect(200);
    expect(step1.body.step).toBe("2fa_setup");
    expect(step1.body.otpauthUrl).toMatch(/^otpauth:\/\/totp\//);

    const code = totp(step1.body.secret, t.clock.now.getTime());
    const step2 = await request(t.app).post("/v1/admin/auth/2fa").send({ challengeToken: step1.body.challengeToken, code }).expect(200);
    expect(step2.body.user).toMatchObject({ role: "admin", adminRole: "super_admin", email: EMAIL });
    expect(step2.body.tokens.refreshToken).toBeUndefined(); // cookie only
    const setCookie = step2.headers["set-cookie"] as unknown as string[];
    expect(setCookie[0]).toMatch(/petals_admin_rt=.*HttpOnly/);

    const refreshed = await request(t.app).post("/v1/auth/refresh").set("Cookie", setCookie[0]!.split(";")[0]!).send({}).expect(200);
    expect(refreshed.body.tokens.accessToken).toBeTruthy();
    expect(refreshed.body.tokens.refreshToken).toBeUndefined();
    // No retry window for admins: sending the spent cookie again ends the sign-in at once.
    await request(t.app).post("/v1/auth/refresh").set("Cookie", setCookie[0]!.split(";")[0]!).send({}).expect(401);

    // Next sign-in goes straight to the code, and the same code can't be used twice.
    t.advance(1);
    const again = await request(t.app).post("/v1/admin/auth/login").send({ email: EMAIL, password: PASSWORD }).expect(200);
    expect(again.body.step).toBe("2fa");
    await request(t.app).post("/v1/admin/auth/2fa").send({ challengeToken: again.body.challengeToken, code }).expect(400);
    t.advance(30);
    const next = totp(step1.body.secret, t.clock.now.getTime());
    await request(t.app).post("/v1/admin/auth/2fa").send({ challengeToken: again.body.challengeToken, code: next }).expect(200);
  });

  it("wrong password and unknown email look the same; 5 failures lock for 15 minutes", async () => {
    const a = await request(t.app).post("/v1/admin/auth/login").send({ email: "nobody@petals.test", password: "x" }).expect(401);
    const b = await request(t.app).post("/v1/admin/auth/login").send({ email: EMAIL, password: "wrong" }).expect(401);
    expect(a.body).toEqual(b.body);
    for (let i = 0; i < 4; i++) await request(t.app).post("/v1/admin/auth/login").send({ email: EMAIL, password: "wrong" });
    const locked = await request(t.app).post("/v1/admin/auth/login").send({ email: EMAIL, password: PASSWORD }).expect(429);
    expect(locked.body.error.code).toBe("account_locked");
    t.advance(15 * 60 + 1);
    await request(t.app).post("/v1/admin/auth/login").send({ email: EMAIL, password: PASSWORD }).expect(200);
  });

  it("admin reset clears a lock, sets the password, and can require a new authenticator", async () => {
    const step1 = await request(t.app).post("/v1/admin/auth/login").send({ email: EMAIL, password: PASSWORD }).expect(200);
    await request(t.app)
      .post("/v1/admin/auth/2fa")
      .send({ challengeToken: step1.body.challengeToken, code: totp(step1.body.secret, t.clock.now.getTime()) })
      .expect(200);
    for (let i = 0; i < 5; i++) await request(t.app).post("/v1/admin/auth/login").send({ email: EMAIL, password: "wrong" });
    await request(t.app).post("/v1/admin/auth/login").send({ email: EMAIL, password: PASSWORD }).expect(429);

    await resetAdmin(t.ctx, { email: EMAIL, password: "a-brand-new-password", reset2fa: false });
    await request(t.app).post("/v1/admin/auth/login").send({ email: EMAIL, password: PASSWORD }).expect(401);
    const ok = await request(t.app).post("/v1/admin/auth/login").send({ email: EMAIL, password: "a-brand-new-password" }).expect(200);
    expect(ok.body.step).toBe("2fa"); // authenticator kept

    await resetAdmin(t.ctx, { email: EMAIL, password: "a-brand-new-password", reset2fa: true });
    const fresh = await request(t.app).post("/v1/admin/auth/login").send({ email: EMAIL, password: "a-brand-new-password" }).expect(200);
    expect(fresh.body.step).toBe("2fa_setup");
    expect(fresh.body.secret).not.toBe(step1.body.secret);
  });

  it("the challenge token expires after 5 minutes", async () => {
    const step1 = await request(t.app).post("/v1/admin/auth/login").send({ email: EMAIL, password: PASSWORD }).expect(200);
    t.advance(301);
    const code = totp(step1.body.secret, t.clock.now.getTime());
    const res = await request(t.app).post("/v1/admin/auth/2fa").send({ challengeToken: step1.body.challengeToken, code }).expect(401);
    expect(res.body.error.code).toBe("challenge_expired");
  });
});

describe("demo mode without 2FA", () => {
  it("password alone signs in when ADMIN_REQUIRE_2FA=false, and production refuses that setting", async () => {
    const demo = await createTestApp({ env: { ADMIN_REQUIRE_2FA: "false" } });
    await createAdmin(demo.ctx, { email: "demo@petals.test", name: "Demo", password: "a-long-test-password", adminRole: "super_admin" });
    const res = await request(demo.app).post("/v1/admin/auth/login").send({ email: "demo@petals.test", password: "a-long-test-password" }).expect(200);
    expect(res.body.step).toBe("done");
    expect(res.body.user).toMatchObject({ role: "admin", adminRole: "super_admin" });
    await request(demo.app).get("/v1/me").set("Authorization", `Bearer ${res.body.tokens.accessToken}`).expect(200);
    await request(demo.app).post("/v1/admin/auth/login").send({ email: "demo@petals.test", password: "wrong" }).expect(401);
    await demo.handle.close();
    const { loadConfig } = await import("../src/config");
    expect(() =>
      loadConfig({ NODE_ENV: "production", ADMIN_REQUIRE_2FA: "false", DATABASE_URL: "postgres://x", JWT_ACCESS_SECRET: "a".repeat(32), OTP_PEPPER: "b".repeat(32), DATA_ENCRYPTION_KEY: Buffer.alloc(32).toString("base64"), STRIPE_SECRET_KEY: "sk", STRIPE_WEBHOOK_SECRET: "wh", PUBLIC_URL: "https://x.example", SMS_PROVIDER: "quo", QUO_API_KEY: "k", QUO_FROM: "+1555" }),
    ).toThrow(/not allowed in production/);
  });
});

describe("QuoSmsProvider", () => {
  it("uses the versioned API for PN ids and the v1 API for numbers", async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const fetchImpl = (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return new Response(JSON.stringify({ data: { id: "AC123", status: "queued" } }), { status: 202 });
    }) as unknown as typeof fetch;

    const byId = new QuoSmsProvider({ apiKey: "key", from: "PNabc", baseUrl: "https://api.quo.com", fetchImpl });
    expect(await byId.send(PHONE, "hi")).toEqual({ providerMessageId: "AC123", status: "queued" });
    expect(calls[0]!.url).toBe("https://api.quo.com/messages");
    const headers = calls[0]!.init.headers as Record<string, string>;
    expect(headers.Authorization).toBe("key");
    expect(headers["Quo-Api-Version"]).toBe("2026-03-30");
    expect(JSON.parse(calls[0]!.init.body as string)).toEqual({ content: "hi", from: "PNabc", to: [PHONE] });

    const byNumber = new QuoSmsProvider({ apiKey: "key", from: "+15550001111", baseUrl: "https://api.quo.com", fetchImpl });
    await byNumber.send(PHONE, "hi");
    expect(calls[1]!.url).toBe("https://api.quo.com/v1/messages");
    expect((calls[1]!.init.headers as Record<string, string>)["Quo-Api-Version"]).toBeUndefined();
  });

  it("surfaces Quo errors", async () => {
    const fetchImpl = (async () =>
      new Response(JSON.stringify({ message: "International messaging is not enabled for the sender phone number", title: "Forbidden" }), {
        status: 403,
      })) as unknown as typeof fetch;
    const p = new QuoSmsProvider({ apiKey: "k", from: "PNx", baseUrl: "https://api.quo.com", fetchImpl });
    await expect(p.send(PHONE, "hi")).rejects.toThrow(/403: International messaging is not enabled/);
  });
});
