import request from "supertest";
import { eq } from "drizzle-orm";
import type { AppContext } from "../src/context";
import { partnerBankAccounts, partnerDocuments, partnerProfiles, services, users, zones } from "../src/db/schema";
import { createAdmin } from "../src/modules/auth/admin.service";
import { totp } from "../src/lib/totp";
import { encrypt } from "../src/lib/crypto";
import { ensurePartnerProfile } from "../src/modules/partners/partner.service";
import { seedCatalog } from "../src/scripts/seed-catalog";
import { createTestApp, lastCode } from "./helpers";
import { fromLocal } from "../src/lib/time";

export type T = Awaited<ReturnType<typeof createTestApp>>;

/** Santa Monica, close to the zone centre. */
export const SANTA_MONICA = { lat: 34.0189, lng: -118.4931 };

export async function setup() {
  // These tests jump the clock days ahead, so sessions must outlive the jumps.
  const t = await createTestApp({ env: { ACCESS_TOKEN_TTL_SECONDS: String(60 * 86_400), REFRESH_TOKEN_TTL_DAYS: "90" } });
  await seedCatalog(t.ctx);
  return t;
}

let phoneSeq = 1000;
export function nextPhone() {
  phoneSeq += 1;
  return `+1424555${String(phoneSeq % 10_000).padStart(4, "0")}`;
}

export async function signIn(t: T, role: "customer" | "partner", phone = nextPhone()) {
  t.advance(61); // stay clear of the resend wait between sign-ins
  await request(t.app).post("/v1/auth/otp/request").send({ phone, role }).expect(200);
  const res = await request(t.app).post("/v1/auth/otp/verify").send({ phone, role, code: lastCode(t.ctx.sms) }).expect(200);
  const token = res.body.tokens.accessToken as string;
  return { id: res.body.user.id as string, token, phone, auth: { Authorization: `Bearer ${token}` } };
}

export async function adminSession(t: T, adminRole: "ops" | "support" | "finance" | "super_admin" = "super_admin") {
  const email = `${adminRole}.${phoneSeq++}@petals.test`;
  const user = await createAdmin(t.ctx, { email, name: `Test ${adminRole}`, password: "a-long-test-password", adminRole });
  const step1 = await request(t.app).post("/v1/admin/auth/login").send({ email, password: "a-long-test-password" }).expect(200);
  const step2 = await request(t.app)
    .post("/v1/admin/auth/2fa")
    .send({ challengeToken: step1.body.challengeToken, code: totp(step1.body.secret, t.clock.now.getTime()) })
    .expect(200);
  return { id: user.id, auth: { Authorization: `Bearer ${step2.body.tokens.accessToken}` } };
}

export async function zoneId(ctx: AppContext, slug: string) {
  return (await ctx.db.query.zones.findFirst({ where: eq(zones.slug, slug) }))!.id;
}

export async function serviceId(ctx: AppContext, slug: string) {
  return (await ctx.db.query.services.findFirst({ where: eq(services.slug, slug) }))!.id;
}

/** An approved partner working in Santa Monica with valid documents. */
export async function approvedPartner(t: T, opts: { skills?: string[]; home?: { lat: number; lng: number }; name?: string; autoAccept?: boolean } = {}) {
  const p = await signIn(t, "partner");
  await ensurePartnerProfile(t.ctx, p.id);
  const home = opts.home ?? SANTA_MONICA;
  await t.ctx.db
    .update(partnerProfiles)
    .set({
      applicationStatus: "approved",
      fullName: opts.name ?? "Sofia Ramirez",
      skills: opts.skills ?? ["home-cleaning", "deep-cleaning", "ac-cleaning"],
      zoneIds: [await zoneId(t.ctx, "santa-monica")],
      homeLat: home.lat,
      homeLng: home.lng,
      lastLat: home.lat,
      lastLng: home.lng,
      online: true,
      availability: { days: [0, 1, 2, 3, 4, 5, 6], from: "07:00", to: "21:00", maxJobsPerDay: 4, maxKm: 15, breakMin: 30, autoAccept: !!opts.autoAccept },
    })
    .where(eq(partnerProfiles.userId, p.id));
  await t.ctx.db.update(users).set({ name: opts.name ?? "Sofia Ramirez", status: "active" }).where(eq(users.id, p.id));
  for (const type of ["id_front", "id_back", "work_authorization"]) {
    await t.ctx.db.insert(partnerDocuments).values({ partnerId: p.id, type, fileKey: `doc/${type}`, expiresOn: "2028-01-01", status: "approved", createdAt: new Date(t.clock.now.getTime() - 60_000) });
  }
  await t.ctx.db.insert(partnerBankAccounts).values({ partnerId: p.id, holderName: "Sofia Ramirez", ibanEnc: encrypt("121000358:000123456789", t.ctx.config.dataEncryptionKey), ibanLast4: "6789" });
  return p;
}

export async function addAddress(t: T, auth: Record<string, string>, at = SANTA_MONICA) {
  const res = await request(t.app)
    .post("/v1/me/addresses")
    .set(auth)
    .send({ label: "Home", line1: "1432 7th St, Apt 304", area: "Santa Monica", lat: at.lat, lng: at.lng, propertyType: "apartment", bedrooms: 2 })
    .expect(201);
  return res.body.id as string;
}

/** Thursday 3 Dec 2026, California time. */
export const THU = (time: string) => fromLocal("2026-12-03", time);

export async function payDev(t: T, checkoutUrl: string) {
  const paymentId = checkoutUrl.split("/dev/pay/")[1]!;
  await request(t.app).post(`/dev/pay/${paymentId}/complete`).expect(303);
  return paymentId;
}

export const tinyJpeg = Buffer.from("/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AKp//2Q==", "base64");

export async function uploadPhoto(t: T, auth: Record<string, string>, purpose = "job_photo") {
  const res = await request(t.app).post("/v1/uploads").set(auth).field("purpose", purpose).attach("file", tinyJpeg, { filename: "p.jpg", contentType: "image/jpeg" }).expect(201);
  return res.body.key as string;
}
