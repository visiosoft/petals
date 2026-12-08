import { afterEach, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { addAddress, adminSession, payDev, serviceId, setup, signIn, THU, type T } from "./flows.helpers";

const PASSWORD = "a-long-test-password";

describe("staff accounts", () => {
  let t: T;
  beforeEach(async () => {
    t = await setup();
  });
  afterEach(async () => {
    await t.handle.close();
  });

  const staff = async (auth: { Authorization: string }) => (await request(t.app).get("/v1/admin/staff").set(auth).expect(200)).body as { id: string; email: string; twoFactor: boolean; twoFactorOff: boolean }[];
  const login = (email: string) => request(t.app).post("/v1/admin/auth/login").send({ email, password: PASSWORD }).expect(200);

  it("lets an admin turn their own two-step verification off and on", async () => {
    const me = await adminSession(t, "ops");
    const email = (await staff(me.auth)).find((s) => s.id === me.id)!.email;
    const set = (body: object) => request(t.app).put("/v1/admin/me/2fa").set(me.auth).send(body);

    await set({ enabled: false, password: "wrong" }).expect(400);
    await set({ enabled: false, password: PASSWORD, code: "000000" }).expect(400);
    // Signing in used the current code, so move on to the next one.
    t.clock.now = new Date(t.clock.now.getTime() + 30_000);
    const { totp } = await import("../src/lib/totp");
    const { decrypt } = await import("../src/lib/crypto");
    const cred = await t.ctx.db.query.adminCredentials.findFirst({ where: (c, { eq }) => eq(c.userId, me.id) });
    await set({ enabled: false, password: PASSWORD, code: totp(decrypt(cred!.totpSecretEnc!, t.ctx.config.dataEncryptionKey), t.clock.now.getTime()) }).expect(204);

    expect((await login(email)).body.step).toBe("done");
    expect((await staff(me.auth)).find((s) => s.id === me.id)).toMatchObject({ twoFactor: false, twoFactorOff: true });

    await set({ enabled: true }).expect(204);
    expect((await login(email)).body.step).toBe("2fa_setup");
  });

  it("changes an admin's own password", async () => {
    const me = await adminSession(t, "ops");
    const email = (await staff(me.auth)).find((s) => s.id === me.id)!.email;
    const change = (currentPassword: string, newPassword: string) => request(t.app).put("/v1/admin/me/password").set(me.auth).send({ currentPassword, newPassword });

    await change("wrong", "another-long-password").expect(400);
    await change(PASSWORD, "short").expect(400);
    await change(PASSWORD, "another-long-password").expect(204);
    await request(t.app).post("/v1/admin/auth/login").send({ email, password: PASSWORD }).expect(401);
    await request(t.app).post("/v1/admin/auth/login").send({ email, password: "another-long-password" }).expect(200);
  });

  it("lets only a super admin delete other staff, and frees the email", async () => {
    const owner = await adminSession(t);
    const ops = await adminSession(t, "ops");
    const email = (await staff(owner.auth)).find((s) => s.id === ops.id)!.email;
    const del = (id: string, auth = owner.auth) => request(t.app).delete(`/v1/admin/staff/${id}`).set(auth);

    await del(owner.id, ops.auth).expect(403);
    await del(owner.id).expect(400);
    await del(ops.id).expect(204);
    await del(ops.id).expect(404);
    expect((await staff(owner.auth)).map((s) => s.id)).toEqual([owner.id]);
    await request(t.app).post("/v1/admin/auth/login").send({ email, password: PASSWORD }).expect(401);
    await request(t.app).post("/v1/admin/staff").set(owner.auth).send({ email, name: "Back again", adminRole: "ops" }).expect(201);
  });
});

describe("adding a partner", () => {
  it("creates a pending applicant with that number", async () => {
    const t = await setup();
    const owner = await adminSession(t);
    const add = (phone: string, auth = owner.auth) => request(t.app).post("/v1/admin/partners").set(auth).send({ name: "Maria Lopez", phone });

    await add("12345").expect(400);
    await add("(310) 555-0188", (await adminSession(t, "support")).auth).expect(403);
    const { id } = (await add("(310) 555-0188").expect(201)).body;
    await add("+13105550188").expect(409);
    const detail = await request(t.app).get(`/v1/admin/partners/${id}`).set(owner.auth).expect(200);
    expect(JSON.stringify(detail.body)).toContain("Maria Lopez");
    await t.handle.close();
  });
});

describe("office sign-up", () => {
  it("takes details and documents from the office, then the partner can be approved", async () => {
    const t = await setup();
    const owner = await adminSession(t);
    const { id } = (await request(t.app).post("/v1/admin/partners").set(owner.auth).send({ name: "Ana", phone: "(310) 555-0144" }).expect(201)).body;
    const base = `/v1/admin/partners/${id}`;
    const zone = (await t.ctx.db.query.zones.findFirst())!;
    await request(t.app).put(`${base}/profile`).set(owner.auth).send({ fullName: "Ana Ruiz", skills: ["home-cleaning"], zoneIds: [zone.id] }).expect(200);

    const upload = async () => (await request(t.app).post("/v1/uploads").set(owner.auth).field("purpose", "document").attach("file", Buffer.from("x"), { filename: "a.jpg", contentType: "image/jpeg" }).expect(201)).body.key as string;
    for (const type of ["id_front", "id_back", "work_authorization"]) {
      await request(t.app).post(`${base}/documents`).set(owner.auth).send({ type, fileKey: await upload(), expiresOn: type === "id_back" ? "2030-01-01" : null }).expect(201);
    }
    await request(t.app).post(`${base}/review`).set(owner.auth).send({ decision: "approve" }).expect(200);
    const detail = (await request(t.app).get(base).set(owner.auth).expect(200)).body;
    expect(detail).toMatchObject({ applicationStatus: "approved", status: "active", name: "Ana Ruiz" });
    expect(detail.documents).toHaveLength(3);

    // With no home location, they are still offered for a Friday job in their area.
    const customer = await signIn(t, "customer");
    const addressId = await addAddress(t, customer.auth);
    const booked = await request(t.app)
      .post("/v1/bookings")
      .set(customer.auth)
      .send({ serviceId: await serviceId(t.ctx, "home-cleaning"), addressId, startAt: new Date(THU("10:00").getTime() + 86_400_000).toISOString(), cleaners: 1, durationMin: 180, payment: "card" })
      .expect(201);
    await payDev(t, booked.body.checkoutUrl);
    const zoneIds = (await t.ctx.db.query.zones.findMany()).map((z) => z.id);
    await request(t.app).put(`${base}/profile`).set(owner.auth).send({ zoneIds }).expect(200);
    const candidates = await request(t.app).get(`/v1/admin/bookings/${booked.body.booking.id}/candidates`).set(owner.auth).expect(200);
    expect(JSON.stringify(candidates.body)).toContain(id);
    await t.handle.close();
  });
});
