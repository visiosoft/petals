import { afterEach, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { ratings } from "../src/db/schema";
import { setSetting } from "../src/modules/settings/settings.service";
import { setup, type T } from "./flows.helpers";

describe("trust signals", () => {
  let t: T;
  beforeEach(async () => {
    t = await setup();
  });
  afterEach(async () => {
    await t.handle.close();
  });

  const trust = async () => (await request(t.app).get("/v1/catalog").expect(200)).body.trust;
  /** Ratings without the bookings behind them: only the average and count matter here. */
  const rate = async (stars: number, n: number) => {
    await t.ctx.db.execute(sql`set session_replication_role = replica`);
    await t.ctx.db.insert(ratings).values(Array.from({ length: n }, () => ({ bookingId: randomUUID(), customerId: randomUUID(), partnerId: randomUUID(), stars })));
  };

  it("shows nothing until there is something real to show", async () => {
    expect(await trust()).toEqual({ google: null, customers: null, testimonials: [] });
  });

  it("shows the Google figures and quotes the owner entered", async () => {
    const quote = { name: "Dana R.", area: "Venice", text: "Spotless kitchen and right on time." };
    await setSetting(t.ctx, "trust", { googleRating: 4.8, googleReviewCount: 52, googleReviewsUrl: "https://g.page/r/example", testimonials: [quote] }, randomUUID());
    expect(await trust()).toMatchObject({ google: { rating: 4.8, count: 52, url: "https://g.page/r/example" }, testimonials: [quote] });
    await expect(setSetting(t.ctx, "trust", { googleRating: 4.8, googleReviewCount: 52, googleReviewsUrl: "javascript:alert(1)", testimonials: [] }, randomUUID())).rejects.toThrow();
  });

  it("shows our own average only once enough customers have rated", async () => {
    await t.ctx.db.delete(ratings);
    await rate(5, 9);
    expect((await trust()).customers).toBeNull();
    await rate(4, 1);
    expect((await trust()).customers).toEqual({ rating: 4.9, count: 10 });
  });
});
