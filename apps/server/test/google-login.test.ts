import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import { createTestApp } from "./helpers";
import { createAdmin } from "../src/modules/auth/admin.service";
import { ADMIN_REFRESH_COOKIE } from "../src/modules/auth/routes";

type App = Awaited<ReturnType<typeof createTestApp>>;

async function stateFrom(t: App): Promise<string> {
  const start = await request(t.app).get("/v1/admin/auth/google/start").expect(302);
  return new URL(start.headers.location as string).searchParams.get("state")!;
}

describe("Sign in with Google (admin)", () => {
  let t: App;
  afterEach(async () => {
    await t.handle.close();
    vi.unstubAllGlobals();
  });

  it("400s when Google isn't configured", async () => {
    t = await createTestApp();
    await request(t.app).get("/v1/admin/auth/google/start").expect(400);
  });

  it("redirects to Google's consent screen when configured", async () => {
    t = await createTestApp({ env: { GOOGLE_CLIENT_ID: "id", GOOGLE_CLIENT_SECRET: "secret" } });
    const res = await request(t.app).get("/v1/admin/auth/google/start").expect(302);
    expect(res.headers.location).toContain("accounts.google.com");
  });

  it("signs straight in (no password, no TOTP) when the Google account matches an existing admin", async () => {
    t = await createTestApp({ env: { GOOGLE_CLIENT_ID: "id", GOOGLE_CLIENT_SECRET: "secret" } });
    await createAdmin(t.ctx, { email: "ops@example.com", name: "Ops", password: "a-long-test-password", adminRole: "ops" });

    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url.includes("oauth2.googleapis.com")) return new Response(JSON.stringify({ access_token: "tok" }), { status: 200 });
        return new Response(JSON.stringify({ email: "ops@example.com", verified_email: true }), { status: 200 });
      }),
    );

    const state = await stateFrom(t);
    const res = await request(t.app).get(`/v1/admin/auth/google/callback?code=abc&state=${state}`).expect(302);
    expect(res.headers.location).toBe(`${t.ctx.config.adminWebUrl}/`);
    const setCookie = res.headers["set-cookie"] as unknown as string[] | undefined;
    expect(setCookie?.some((c) => c.startsWith(`${ADMIN_REFRESH_COOKIE}=`))).toBe(true);
  });

  it("refuses an unlinked Google account, and a tampered state", async () => {
    t = await createTestApp({ env: { GOOGLE_CLIENT_ID: "id", GOOGLE_CLIENT_SECRET: "secret" } });
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url.includes("oauth2.googleapis.com")) return new Response(JSON.stringify({ access_token: "tok" }), { status: 200 });
        return new Response(JSON.stringify({ email: "nobody@example.com", verified_email: true }), { status: 200 });
      }),
    );

    const state = await stateFrom(t);
    const noAccount = await request(t.app).get(`/v1/admin/auth/google/callback?code=abc&state=${state}`).expect(302);
    expect(noAccount.headers.location).toBe(`${t.ctx.config.adminWebUrl}/login?google=no_account`);
    expect(noAccount.headers["set-cookie"]).toBeUndefined();

    const tampered = await request(t.app).get(`/v1/admin/auth/google/callback?code=abc&state=not-a-real-token`).expect(302);
    expect(tampered.headers.location).toBe(`${t.ctx.config.adminWebUrl}/login?google=invalid_state`);
  });
});
