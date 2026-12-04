/**
 * Demo data for exploring the apps in development: approved partners, customers,
 * bookings in different states, a subscription and a business account.
 * Runs inside the dev server (POST /dev/seed-demo) so it can share the embedded
 * database. Never available in production.
 *
 * Demo phones (sign in with the code printed in the server terminal):
 *   Customers +13105550101 (Maria), +13105550102 (James)
 *   Partners  +13105550201 (Sofia), +13105550202 (Grace), +13105550203 (Joseph, technician)
 */
import { eq } from "drizzle-orm";
import type { AppContext } from "../context";
import { bookings, partnerBankAccounts, partnerDocuments, partnerProfiles, payments, services, users, zones } from "../db/schema";
import { encrypt } from "../lib/crypto";
import { addDays, localParts, fromLocal } from "../lib/time";
import { createBooking } from "../modules/bookings/booking.service";
import { transition } from "../modules/bookings/booking.state";
import { assignPartner } from "../modules/dispatch/dispatch.service";
import { paymentSucceeded } from "../modules/money/payment.service";
import { saveAddress } from "../modules/customers/customer.service";
import { ensurePartnerProfile } from "../modules/partners/partner.service";
import { addSite, createBusiness, createContract } from "../modules/business/business.service";
import { creditWallet } from "../modules/money/ledger.service";
import { seedCatalog } from "./seed-catalog";

async function user(ctx: AppContext, role: "customer" | "partner", phone: string, name: string) {
  const existing = await ctx.db.query.users.findFirst({ where: eq(users.phone, phone) });
  if (existing && existing.role === role) return existing;
  const [row] = await ctx.db.insert(users).values({ role, phone, name, status: "active" }).returning();
  return row!;
}

async function partner(ctx: AppContext, phone: string, name: string, at: { lat: number; lng: number }, skills: string[], zoneSlugs: string[]) {
  const u = await user(ctx, "partner", phone, name);
  await ensurePartnerProfile(ctx, u.id);
  const zoneIds = (await ctx.db.select().from(zones)).filter((z) => zoneSlugs.includes(z.slug)).map((z) => z.id);
  await ctx.db
    .update(partnerProfiles)
    .set({
      fullName: name,
      dateOfBirth: "1991-03-14",
      nationality: "Philippines",
      languages: ["English"],
      homeArea: "Los Angeles",
      homeLat: at.lat,
      homeLng: at.lng,
      lastLat: at.lat,
      lastLng: at.lng,
      skills,
      zoneIds,
      applicationStatus: "approved",
      tier: "silver",
      quizScore: 5,
      online: true,
      ratingSum: 49,
      ratingCount: 10,
      jobsDone: 10,
      offersReceived: 12,
      offersAccepted: 10,
      availability: { days: [0, 1, 2, 3, 4, 5, 6], from: "07:00", to: "21:00", maxJobsPerDay: 4, maxKm: 20, breakMin: 30, autoAccept: false },
    })
    .where(eq(partnerProfiles.userId, u.id));
  const hasDocs = await ctx.db.query.partnerDocuments.findFirst({ where: eq(partnerDocuments.partnerId, u.id) });
  if (!hasDocs) {
    for (const type of ["id_front", "id_back", "work_authorization", "selfie"]) {
      await ctx.db.insert(partnerDocuments).values({ partnerId: u.id, type, fileKey: `demo/${type}.jpg`, expiresOn: type === "id_back" ? addDays(localParts(ctx.now()).date, 12) : "2028-08-02", status: "approved" });
    }
    await ctx.db
      .insert(partnerBankAccounts)
      .values({ partnerId: u.id, holderName: name, ibanEnc: encrypt("121000358:000123456789", ctx.config.dataEncryptionKey), ibanLast4: "6789", bankName: null })
      .onConflictDoNothing();
  }
  return u;
}

async function payNow(ctx: AppContext, bookingId: string) {
  const p = await ctx.db.query.payments.findFirst({ where: eq(payments.bookingId, bookingId) });
  if (p) await paymentSucceeded(ctx, p.id, undefined, { providerCustomerId: "dev_customer", providerMethodId: `dev_pm_${bookingId.slice(0, 6)}`, brand: "visa", last4: "4821", expMonth: 12, expYear: 2030 });
}

export async function seedDemo(ctx: AppContext) {
  await seedCatalog(ctx);
  const svc = async (slug: string) => (await ctx.db.query.services.findFirst({ where: eq(services.slug, slug) }))!;
  const home = await svc("home-cleaning");
  const deep = await svc("deep-cleaning");
  const ac = await svc("ac-cleaning");
  const office = await svc("office-cleaning");

  const sofia = await partner(ctx, "+13105550201", "Sofia Ramirez", { lat: 34.0195, lng: -118.4912 }, ["home-cleaning", "deep-cleaning", "move-in-out"], ["santa-monica", "venice", "west-la", "beverly-hills"]);
  const grace = await partner(ctx, "+13105550202", "Grace Kim", { lat: 34.0407, lng: -118.4468 }, ["home-cleaning", "office-cleaning", "deep-cleaning"], ["west-la", "downtown-la", "santa-monica", "hollywood"]);
  const joseph = await partner(ctx, "+13105550203", "Joseph Nguyen", { lat: 34.0407, lng: -118.2468 }, ["ac-cleaning", "office-cleaning"], ["downtown-la", "silver-lake", "santa-monica", "west-la"]);

  const maria = await user(ctx, "customer", "+13105550101", "Maria Lopez");
  const james = await user(ctx, "customer", "+13105550102", "James Carter");
  const mAddr = await saveAddress(ctx, { userId: maria.id }, { label: "Home", line1: "1432 7th St, Apt 304", area: "Santa Monica", city: "Santa Monica", lat: 34.0189, lng: -118.4931, propertyType: "apartment", bedrooms: 2, accessNotes: "Guest parking level P2 · cat at home" });
  const aAddr = await saveAddress(ctx, { userId: james.id }, { label: "Home", line1: "2210 Ocean Park Blvd", area: "Santa Monica", city: "Santa Monica", lat: 34.0159, lng: -118.4643, propertyType: "villa", bedrooms: 4, accessNotes: "Gate code 2291#. Ring the side door." });
  await creditWallet(ctx, maria.id, 120_00, "wallet_credit", { note: "Welcome credit (demo)", silent: true });

  const today = localParts(ctx.now()).date;
  const tomorrow = addDays(today, 1);
  const created: string[] = [];
  const book = async (input: Parameters<typeof createBooking>[1]) => {
    const r = await createBooking(ctx, input);
    created.push(r.booking.ref);
    return r.booking;
  };

  // Tomorrow 10:00 — paid, waiting for dispatch.
  const b1 = await book({ customerId: maria.id, serviceId: home.id, addressId: mAddr.id, startAt: fromLocal(tomorrow, "10:00"), cleaners: 1, durationMin: 180, bringSupplies: true, payment: "card", createdBy: { id: maria.id, role: "customer" } });
  await payNow(ctx, b1.id);

  // Tomorrow 14:00 — deep clean, two cleaners, assigned.
  const b2 = await book({ customerId: james.id, serviceId: deep.id, addressId: aAddr.id, startAt: fromLocal(tomorrow, "14:00"), cleaners: 2, durationMin: 180, bringSupplies: true, payment: "card", createdBy: { id: james.id, role: "customer" } });
  await payNow(ctx, b2.id);
  await assignPartner(ctx, b2.id, sofia.id, { by: "admin" });
  await assignPartner(ctx, b2.id, grace.id, { by: "admin" });

  // Later today — AC, technician on the way (if there's still time today).
  const hourNow = Number(localParts(ctx.now()).time.slice(0, 2));
  if (hourNow < 18) {
    const b3 = await book({ customerId: james.id, serviceId: ac.id, addressId: aAddr.id, startAt: fromLocal(today, `${String(Math.max(hourNow + 1, 8)).padStart(2, "0")}:00`), units: 3, payment: "cash", createdBy: { role: "admin" } });
    await assignPartner(ctx, b3.id, joseph.id, { by: "admin" });
    await transition(ctx, b3.id, "on_the_way", { id: joseph.id, role: "partner" });
  }

  // Last week — completed and closed.
  const lastWeek = addDays(today, -6);
  const b4 = await book({ customerId: maria.id, serviceId: home.id, addressId: mAddr.id, startAt: fromLocal(tomorrow, "16:00"), cleaners: 1, durationMin: 120, payment: "wallet", createdBy: { id: maria.id, role: "customer" } });
  await assignPartner(ctx, b4.id, sofia.id, { by: "admin" });
  for (const to of ["on_the_way", "arrived", "in_progress", "completed"] as const) await transition(ctx, b4.id, to, { id: sofia.id, role: "partner" });
  await transition(ctx, b4.id, "closed", { id: maria.id, role: "customer" });
  await ctx.db.update(bookings).set({ startAt: fromLocal(lastWeek, "10:00"), endAt: fromLocal(lastWeek, "12:00") }).where(eq(bookings.id, b4.id));

  // Business account with a weekday office contract.
  const biz = await createBusiness(ctx, (await ctx.db.query.users.findFirst({ where: eq(users.role, "admin") }))?.id ?? maria.id, {
    name: "Pacific Ventures LLC",
    trn: "12-3456789",
    billingEmail: "accounts@example.com",
    owner: { phone: "+13105550103", name: "Daniel Brooks" },
  });
  const site = await addSite(ctx, biz.id, { name: "Downtown LA HQ", address: { line1: "633 W 5th St, Suite 1200", area: "Downtown LA", lat: 34.0503, lng: -118.2551 }, areaM2: 450, contactName: "Priya Menon", contactPhone: "+12135550123" });
  await createContract(ctx, maria.id, {
    businessId: biz.id,
    siteId: site.id,
    serviceId: office.id,
    description: "Office cleaning, Mon–Fri evenings",
    schedule: { days: [1, 2, 3, 4, 5], startTime: "18:00", durationMin: 180, cleaners: 2, bringSupplies: true },
    visitPriceFils: 320_00,
    startsOn: today,
    endsOn: addDays(today, 365),
  });

  return { bookings: created, partners: 3, customers: 3, business: biz.name };
}
