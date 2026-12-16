import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import { adminSession, setup, type T } from "./flows.helpers";
import { googleMailConnections } from "../src/db/schema";
import { encrypt } from "../src/lib/crypto";
import { createGoogleAwareMailer } from "../src/modules/integrations/google-mail";
import type { Mailer } from "../src/lib/mail";

describe("Google mail connection", () => {
  let t: T;
  beforeEach(async () => {
    t = await setup();
  });
  afterEach(async () => {
    await t.handle.close();
  });

  it("says Google isn't set up when no client id/secret is configured", async () => {
    const me = await adminSession(t);
    expect((await request(t.app).get("/v1/admin/integrations/google").set(me.auth).expect(200)).body).toEqual({ connected: false });
    await request(t.app).get("/v1/admin/integrations/google/connect-url").set(me.auth).expect(400);
  });

  it("only a super admin can see or manage the connection", async () => {
    const ops = await adminSession(t, "ops");
    await request(t.app).get("/v1/admin/integrations/google").set(ops.auth).expect(403);
  });

  it("reports a connected account, and disconnecting removes it", async () => {
    const me = await adminSession(t);
    await t.ctx.db.insert(googleMailConnections).values({ id: "default", email: "ops@example.com", refreshTokenEnc: encrypt("refresh-token", t.ctx.config.dataEncryptionKey), connectedByUserId: me.id });

    expect((await request(t.app).get("/v1/admin/integrations/google").set(me.auth).expect(200)).body).toEqual({ connected: true, email: "ops@example.com" });

    await request(t.app).delete("/v1/admin/integrations/google").set(me.auth).expect(204);
    expect((await request(t.app).get("/v1/admin/integrations/google").set(me.auth).expect(200)).body).toEqual({ connected: false });
  });
});

describe("createGoogleAwareMailer", () => {
  const ctx = (google: { clientId: string; clientSecret: string } | undefined, db: unknown) =>
    ({ config: { google, dataEncryptionKey: Buffer.alloc(32, 7) }, db, now: () => new Date(), logger: { error: () => {} } }) as never;

  it("falls back to the SMTP mailer when nothing is connected", async () => {
    const smtp: Mailer = { enabled: true, send: vi.fn(async () => {}) };
    const db = { query: { googleMailConnections: { findFirst: async () => undefined } } };
    const mailer = createGoogleAwareMailer(ctx({ clientId: "id", clientSecret: "secret" }, db), smtp);
    await mailer.send({ to: "a@example.com", subject: "s", text: "t" });
    expect(smtp.send).toHaveBeenCalledWith({ to: "a@example.com", subject: "s", text: "t" });
  });

  it("sends through Gmail once connected, refreshing the access token first", async () => {
    const db = {
      query: { googleMailConnections: { findFirst: async () => ({ email: "ops@example.com", refreshTokenEnc: encrypt("refresh-token", Buffer.alloc(32, 7)) }) } },
    };
    const calls: string[] = [];
    const fetchMock = vi.fn(async (url: string) => {
      calls.push(url);
      if (url.includes("oauth2.googleapis.com")) return new Response(JSON.stringify({ access_token: "access-123" }), { status: 200 });
      return new Response("{}", { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);

    const smtp: Mailer = { enabled: false, send: vi.fn(async () => {}) };
    const mailer = createGoogleAwareMailer(ctx({ clientId: "id", clientSecret: "secret" }, db), smtp);
    await mailer.send({ to: "a@example.com", subject: "s", text: "t" });

    expect(smtp.send).not.toHaveBeenCalled();
    expect(calls.some((u) => u.includes("gmail.googleapis.com"))).toBe(true);
    vi.unstubAllGlobals();
  });
});
