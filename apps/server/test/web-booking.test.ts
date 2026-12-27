import { afterEach, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { SANTA_MONICA, THU, adminSession, approvedPartner, serviceId, setup, type T } from "./flows.helpers";

describe("website booking and tracking", () => {
  let t: T;
  beforeEach(async () => {
    t = await setup();
  });
  afterEach(async () => {
    await t.handle.close();
  });

  const book = async () =>
    request(t.app)
      .post("/v1/guest-bookings")
      .send({
        name: "Test Customer",
        phone: "4245550142",
        address: { line1: "1432 7th St, Santa Monica, CA", ...SANTA_MONICA },
        serviceId: await serviceId(t.ctx, "home-cleaning"),
        startAt: THU("10:00"),
        cleaners: 1,
        durationMin: 180,
        frequency: "weekly",
        notes: "Dog on site",
      })
      .expect(201);
  const track = (ref: string, phone = "4245550142") => request(t.app).post("/v1/track").send({ ref, phone });

  it("reaches the office unpaid, and tracking follows it through to an assigned team", async () => {
    const partner = await approvedPartner(t);
    const admin = await adminSession(t);
    const res = await book();
    const { id, ref } = res.body.booking;
    expect(res.body.checkoutUrl).toBeNull();
    expect(res.body.booking.notes).toContain("weekly");

    const list = await request(t.app).get("/v1/admin/bookings").set(admin.auth).expect(200);
    expect(JSON.stringify(list.body)).toContain(ref);
    expect((await track(ref).expect(200)).body).toMatchObject({ status: "requested", team: [] });

    await request(t.app).post(`/v1/admin/bookings/${id}/status`).set(admin.auth).send({ to: "confirmed", reason: "Checked by phone" }).expect(200);
    await request(t.app).post(`/v1/admin/bookings/${id}/assign`).set(admin.auth).send({ partnerId: partner.id }).expect(200);
    const seen = (await track(ref.toLowerCase()).expect(200)).body;
    expect(seen.status).toBe("partner_assigned");
    expect(seen.team).toEqual([expect.objectContaining({ name: "Sofia R.", location: null })]);
  });

  it("shows nothing without the phone number used to book", async () => {
    const { ref } = (await book()).body.booking;
    await track(ref, "4245550199").expect(404);
  });
});
