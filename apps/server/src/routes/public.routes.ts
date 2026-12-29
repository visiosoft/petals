import express, { Router } from "express";
import multer from "multer";
import { z } from "zod";
import { formatUsd } from "@petals/shared";
import type { AppContext } from "../context";
import { consultationRequests, payments, uploads } from "../db/schema";
import { eq } from "drizzle-orm";
import { AppError } from "../lib/errors";
import { requireAuth } from "../modules/auth/middleware";
import { verifyAccessToken } from "../modules/auth/session.service";
import { bookingDetail, createBooking, findOrCreateCustomer, referralDiscountFor, trackBooking } from "../modules/bookings/booking.service";
import { saveAddress } from "../modules/customers/customer.service";
import { visitInvite } from "../modules/affiliates/affiliate.service";
import { getCatalog, quote, quoteToJson } from "../modules/catalog/catalog.service";
import { dayCapacity, firstBookableDay, nextDays, slotsForDay } from "../modules/catalog/availability.service";
import { handlePaymentEvent, paymentFailed, paymentSucceeded } from "../modules/money/payment.service";
import { seedDemo } from "../scripts/seed-demo";
import { googleConnectCallback } from "../modules/integrations/google-mail";
import { adminGoogleLoginCallback, adminGoogleLoginUrl } from "../modules/auth/google-login";
import { ADMIN_REFRESH_COOKIE, clientInfo, cookieOptions } from "../modules/auth/routes";

const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/webp", "image/heic", "application/pdf"];
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024, files: 1 } });

export const quoteSchema = z.object({
  serviceId: z.string().uuid(),
  cleaners: z.coerce.number().int().min(1).max(10).optional(),
  durationMin: z.coerce.number().int().min(30).max(16 * 60).optional(),
  units: z.coerce.number().int().min(1).max(50).optional(),
  bringSupplies: z.coerce.boolean().optional(),
  addonIds: z.array(z.string().uuid()).optional(),
  extraServices: z.array(
    z.object({
      serviceId: z.string().uuid(),
      cleaners: z.coerce.number().int().min(1).max(10).optional(),
      durationMin: z.coerce.number().int().min(30).max(16 * 60).optional(),
      units: z.coerce.number().int().min(1).max(50).optional(),
      bringSupplies: z.coerce.boolean().optional(),
      addonIds: z.array(z.string().uuid()).optional(),
    }),
  ).max(7).optional(),
  startAt: z.coerce.date(),
  frequency: z.enum(["once", "weekly", "biweekly", "monthly"]).optional(),
  promoCode: z.string().max(40).optional().nullable(),
  bathrooms: z.coerce.number().int().min(0).max(20).nullable().optional(),
  sqft: z.coerce.number().int().min(100).max(100_000).nullable().optional(),
});

/** Webhook must see the raw body to check Stripe's signature — mounted before express.json(). */
export function webhookRoutes(ctx: AppContext): Router {
  const r = Router();
  r.post("/v1/payments/webhook", express.raw({ type: "*/*", limit: "1mb" }), async (req, res) => {
    let event;
    try {
      event = await ctx.payments.parseWebhook(req.body as Buffer, req.get("stripe-signature") ?? undefined);
    } catch (err) {
      ctx.logger.warn({ err }, "webhook signature check failed");
      res.status(400).json({ error: { code: "invalid_signature", message: "Bad signature" } });
      return;
    }
    await handlePaymentEvent(ctx, event);
    res.json({ received: true });
  });
  return r;
}

export function publicRoutes(ctx: AppContext): Router {
  const r = Router();
  const anyUser = requireAuth(ctx);

  r.get("/v1/catalog", async (_req, res) => {
    res.json(await getCatalog(ctx));
  });

  // Signed-in customers get their own price (friend-referral discount, promo limits).
  r.post("/v1/quote", async (req, res) => {
    const input = quoteSchema.partial({ startAt: true }).parse(req.body);
    let customerId: string | undefined;
    const header = req.headers.authorization;
    if (header?.startsWith("Bearer ")) {
      const claims = await verifyAccessToken(ctx, header.slice(7)).catch(() => null);
      if (claims?.role === "customer") customerId = claims.sub;
    }
    const referral = customerId ? await referralDiscountFor(ctx, customerId, input.promoCode) : 0;
    const q = await quote(ctx, { ...input, customerId, manualDiscountFils: referral });
    const json = quoteToJson(q);
    if (referral) json.lines = json.lines.map((l) => (l.label === "Promo" ? { ...l, label: "Friend referral" } : l));
    res.json(json);
  });

  // The website's "Book a consultation" form. No account needed; kept for the office to call back.
  const consultSchema = z.object({
    name: z.string().trim().min(2).max(100),
    phone: z.string().trim().min(7).max(30).regex(/^[0-9+()\-\s.]+$/, "invalid_phone"),
    email: z.string().trim().toLowerCase().email().max(200).optional().or(z.literal("").transform(() => undefined)),
    service: z.string().trim().max(120).optional(),
    bestTime: z.string().trim().max(60).optional(),
    message: z.string().trim().max(1000).optional(),
  });
  const consultSeen = new Map<string, number[]>();
  r.post("/v1/consultations", async (req, res) => {
    const input = consultSchema.parse(req.body);
    // At most 5 requests per hour from one address, so the form can't be used to flood the office.
    const key = req.ip ?? "?";
    const now = Date.now();
    const recent = (consultSeen.get(key) ?? []).filter((t) => now - t < 3600_000);
    if (recent.length >= 5) throw new AppError(429, "too_many_requests", "Please try again later or call us.");
    consultSeen.set(key, [...recent, now]);
    const [row] = await ctx.db.insert(consultationRequests).values(input).returning({ id: consultationRequests.id });
    ctx.logger.info({ id: row!.id }, "consultation request received");
    res.status(201).json({ ok: true });
  });

  // TESTING ONLY: book from the website without the SMS code. Switched off in production
  // (NODE_ENV=production): add phone verification to the booking page before going live.
  // Nothing is charged: the request waits in the admin panel for the office to confirm it.
  const guestSchema = z.object({
    name: z.string().trim().min(2).max(100),
    phone: z.string().trim().min(7).max(30),
    address: z.object({ line1: z.string().trim().min(3).max(300), city: z.string().trim().max(60).optional(), lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) }),
    serviceId: z.string().uuid(),
    startAt: z.coerce.date(),
    cleaners: z.number().int().min(1).max(10).optional(),
    durationMin: z.number().int().min(30).max(16 * 60).optional(),
    units: z.number().int().min(1).max(50).optional(),
    bringSupplies: z.boolean().optional(),
    bedrooms: z.number().int().min(0).max(20).nullable().optional(),
    bathrooms: z.number().int().min(0).max(20).nullable().optional(),
    sqft: z.number().int().min(100).max(100_000).nullable().optional(),
    addonIds: z.array(z.string().uuid()).max(20).optional(),
    frequency: z.enum(["once", "weekly", "biweekly", "monthly"]).default("once"),
    notes: z.string().trim().max(900).nullable().optional(),
  });
  r.post("/v1/guest-bookings", async (req, res) => {
    if (ctx.config.isProd) throw new AppError(404, "not_found", "Not found");
    const { name, phone, address, notes, ...rest } = guestSchema.parse(req.body);
    // Repeat visits are set up by the office, so say clearly what the customer asked for.
    const repeat = rest.frequency === "once" ? null : `Customer asked for ${rest.frequency} visits: set up the repeat.`;
    const customer = await findOrCreateCustomer(ctx, phone, name);
    const saved = await saveAddress(ctx, { userId: customer.id }, { label: "Home", area: "", propertyType: "apartment", bedrooms: rest.bedrooms ?? null, isDefault: true, ...address });
    const { booking, checkoutUrl } = await createBooking(ctx, { ...rest, notes: [repeat, notes].filter(Boolean).join(" ") || null, propertyType: "apartment", addressId: saved.id, payment: "request", customerId: customer.id, createdBy: { id: customer.id, role: "customer" } });
    res.status(201).json({ booking: await bookingDetail(ctx, booking, { role: "customer", id: customer.id }), checkoutUrl });
  });

  // The website's "Track your service". The booking number alone isn't enough (numbers run in
  // order), so the phone number used to book must match too.
  const trackSeen = new Map<string, number[]>();
  r.post("/v1/track", async (req, res) => {
    const input = z.object({ ref: z.string().trim().toUpperCase().min(3).max(20), phone: z.string().trim().min(7).max(30) }).parse(req.body);
    const key = req.ip ?? "?";
    const now = Date.now();
    const recent = (trackSeen.get(key) ?? []).filter((t) => now - t < 600_000);
    if (recent.length >= 60) throw new AppError(429, "too_many_requests", "Please wait a few minutes and try again.");
    trackSeen.set(key, [...recent, now]);
    res.json(await trackBooking(ctx, input.ref, input.phone));
  });

  r.get("/v1/availability", async (req, res) => {
    const q = z
      .object({
        serviceId: z.string().uuid(),
        date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
        durationMin: z.coerce.number().int().min(30).max(16 * 60).default(120),
        cleaners: z.coerce.number().int().min(1).max(10).default(1),
        zoneId: z.string().uuid().optional(),
        /** Comma-separated ids of more services in the same visit: only cleaners who do them all are counted. */
        /** "1" also returns freeDays: the days that have a start time with enough free staff. */
        freeDays: z.enum(["1"]).optional(),
        extraServiceIds: z.string().optional().transform((v) => (v ? v.split(",").filter(Boolean) : [])).pipe(z.array(z.string().uuid()).max(7)),
      })
      .parse(req.query);
    const days = nextDays(ctx, 14);
    const { freeDays, ...rest } = q;
    const base = { ...rest, zoneId: rest.zoneId ?? null };
    const dayFree = freeDays ? await dayCapacity(ctx, days, base) : null;
    res.json({
      days,
      ...(dayFree ? { dayFree, freeDays: days.filter((d) => dayFree[d]! >= base.cleaners) } : {}),
      ...(await slotsForDay(ctx, { ...base, date: rest.date ?? (await firstBookableDay(ctx, days)) })),
    });
  });

  // ── Files ──
  r.post("/v1/uploads", anyUser, upload.single("file"), async (req, res) => {
    const file = req.file;
    if (!file) throw new AppError(400, "file_required", "Attach a file");
    if (!ALLOWED_TYPES.includes(file.mimetype)) throw new AppError(400, "file_type", "Photos (JPG, PNG, WebP, HEIC) or PDF only");
    const purpose = z.enum(["job_photo", "document", "issue", "proof", "extra_charge"]).parse(req.body?.purpose ?? "job_photo");
    const key = await ctx.storage.put(file.buffer, file.mimetype, `${purpose}/${req.auth!.sub}`);
    await ctx.db.insert(uploads).values({ key, ownerId: req.auth!.sub, contentType: file.mimetype, sizeBytes: file.size, purpose });
    res.status(201).json({ key, url: ctx.storage.url(key) });
  });

  r.get(/^\/v1\/files\/(.+)$/, async (req, res) => {
    const key = (req.params as unknown as string[])[0]!;
    const { exp, sig } = z.object({ exp: z.string(), sig: z.string() }).parse(req.query);
    if (!ctx.storage.verify(key, exp, sig, Date.now())) throw new AppError(403, "link_expired", "This link has expired");
    const file = await ctx.storage.get(key);
    if (!file) throw new AppError(404, "not_found", "File not found");
    res.setHeader("Content-Type", file.contentType);
    res.setHeader("Cache-Control", "private, max-age=3600");
    res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
    res.send(file.buffer);
  });

  // ── Affiliate invite link ──
  r.get("/r/:code", async (req, res) => {
    const es = req.acceptsLanguages("en", "es") === "es";
    const promo = await visitInvite(ctx, req.params.code);
    res.status(promo ? 200 : 404).type("html").send(invitePage(ctx.config.customerWebUrl, promo, es));
  });

  // ── After paying on the hosted page ──
  r.get("/pay/done", (req, res) => {
    const ok = req.query.status === "success";
    res.type("html").send(page(ok ? "Payment received" : "Payment not completed", ok ? "You can close this page and go back to the Petals app." : "No money was taken. Go back to the app to try again."));
  });

  // ── Demo data for exploring the apps (development only) ──
  if (!ctx.config.isProd) {
    r.post("/dev/seed-demo", async (_req, res) => {
      res.json(await seedDemo(ctx));
    });
  }

  // ── Local test payment page (only without Stripe keys, never in production) ──
  if (ctx.payments.name === "dev" && !ctx.config.isProd) {
    r.get("/dev/pay/:paymentId", async (req, res) => {
      const p = await ctx.db.query.payments.findFirst({ where: eq(payments.id, req.params.paymentId) });
      if (!p) throw new AppError(404, "not_found", "Payment not found");
      const done = p.state !== "pending";
      res.type("html").send(
        page(
          `Test payment · ${formatUsd(p.amountFils)}`,
          done
            ? `This payment is ${p.state}.`
            : `This is the local stand-in for Stripe Checkout. No real money moves.
               <form method="post" action="/dev/pay/${p.id}/complete"><button class="pay">Pay ${formatUsd(p.amountFils)}</button></form>
               <form method="post" action="/dev/pay/${p.id}/fail"><button class="fail">Simulate a declined card</button></form>`,
        ),
      );
    });
    r.post("/dev/pay/:paymentId/complete", async (req, res) => {
      await paymentSucceeded(ctx, req.params.paymentId, undefined, {
        providerCustomerId: "dev_customer",
        providerMethodId: `dev_pm_${req.params.paymentId.slice(0, 8)}`,
        brand: "visa",
        last4: "4242",
        expMonth: 12,
        expYear: 2030,
      });
      res.redirect(303, "/pay/done?status=success");
    });
    r.post("/dev/pay/:paymentId/fail", async (req, res) => {
      await paymentFailed(ctx, req.params.paymentId, "Your card was declined (test)");
      res.redirect(303, "/pay/done?status=failed");
    });
  }

  r.get("/v1/admin/integrations/google/callback", async (req, res) => {
    const url = await googleConnectCallback(ctx, { code: req.query.code as string | undefined, state: req.query.state as string | undefined, error: req.query.error as string | undefined });
    res.redirect(302, url);
  });

  r.get("/v1/admin/auth/google/start", async (_req, res) => {
    res.redirect(302, await adminGoogleLoginUrl(ctx));
  });
  r.get("/v1/admin/auth/google/callback", async (req, res) => {
    const result = await adminGoogleLoginCallback(ctx, { code: req.query.code as string | undefined, state: req.query.state as string | undefined, error: req.query.error as string | undefined }, clientInfo(req));
    if (!result.ok) return void res.redirect(302, `${ctx.config.adminWebUrl}/login?google=${result.reason}`);
    res.cookie(ADMIN_REFRESH_COOKIE, result.session.tokens.refreshToken, cookieOptions(ctx));
    res.redirect(302, `${ctx.config.adminWebUrl}/`);
  });

  return r;
}

/** What someone sees after following an affiliate's link: their code, and ways into the app. */
function invitePage(webUrl: string | undefined, promo: { code: string; type: string; percentBps: number | null; amountFils: number | null; firstBookingOnly: boolean } | null, es: boolean) {
  const lang = es ? "es" : "en";
  if (!promo) {
    return page(es ? "Este enlace ya no está activo" : "This link is no longer active", es ? "Aún puedes reservar tu limpieza en la app Petals." : "You can still book your cleaning in the Petals app.", lang);
  }
  // The code has passed AFFILIATE_CODE (letters, numbers, - and _), so it is safe to put in the page.
  const code = promo.code;
  const value = promo.type === "percent" ? `${(promo.percentBps ?? 0) / 100}%` : formatUsd(promo.amountFils ?? 0, lang);
  const hasDiscount = (promo.percentBps ?? 0) > 0 || (promo.amountFils ?? 0) > 0;
  const offer = !hasDiscount
    ? es ? "Usa este código al reservar:" : "Use this code when you book:"
    : es
      ? `Obtén ${value} de descuento${promo.firstBookingOnly ? " en tu primera reserva" : ""} con el código:`
      : `Get ${value} off${promo.firstBookingOnly ? " your first booking" : ""} with code:`;
  const web = webUrl ? `<a class="btn pay" href="${webUrl}/?invite=${code}">${es ? "Reservar en la web" : "Book on the web"}</a>` : "";
  const app = `<a class="btn ${webUrl ? "alt" : "pay"}" href="petals://?invite=${code}">${es ? "Abrir en la app Petals" : "Open in the Petals app"}</a>`;
  return page(es ? "Te invitaron a Petals" : "You're invited to Petals", `${offer}<strong class="code">${code}</strong>${web}${app}`, lang);
}

function page(title: string, body: string, lang = "en") {
  return `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title>
<style>body{font-family:system-ui,sans-serif;background:#FAFAF7;color:#14201F;display:grid;place-items:center;min-height:100vh;margin:0;padding:24px}
main{background:#fff;border-radius:16px;box-shadow:0 4px 16px rgba(20,32,31,.08);padding:32px;max-width:420px;width:100%}
h1{font-size:22px;margin:0 0 12px}p{color:#4B5856;line-height:1.5}button{width:100%;height:52px;border:0;border-radius:999px;font-weight:700;font-size:16px;margin-top:12px;cursor:pointer}
.btn{display:flex;align-items:center;justify-content:center;height:52px;border-radius:999px;font-weight:700;text-decoration:none;margin-top:12px}.alt{background:#E6F2EF;color:#0088C4}
.code{display:block;margin:12px 0;padding:14px;border:2px dashed #0088C4;border-radius:12px;text-align:center;font-size:26px;letter-spacing:2px;color:#0088C4}
.pay{background:#0088C4;color:#fff}.fail{background:#FEE2E2;color:#991B1B}</style></head>
<body><main><h1>${title}</h1><p>${body}</p></main></body></html>`;
}
