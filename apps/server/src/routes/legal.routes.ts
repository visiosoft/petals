import { Router } from "express";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { normalizePhone } from "@petals/shared";
import type { AppContext } from "../context";
import { users } from "../db/schema";
import { AppError } from "../lib/errors";
import { requestOtp, verifyOtp } from "../modules/auth/otp.service";
import { getSetting } from "../modules/settings/settings.service";
import { deleteAccount, type DeletionBlocker } from "../modules/users/deletion.service";

/**
 * Public pages that Google Play asks for: the privacy policy, and account deletion that works
 * without the app. Plain forms, no scripts. Have a lawyer check the wording, and keep it in
 * step with what the apps really collect (docs/google-play.md, "Data safety").
 */
const BUSINESS = "Petals Estate and Commercial Care Services";
const UPDATED = "December 8, 2026";

const BLOCKERS: Record<DeletionBlocker, string> = {
  account_suspended: "The account is suspended.",
  open_bookings: "There are bookings that are not finished.",
  active_subscription: "There is an active subscription.",
  wallet_balance: "There is money in your wallet.",
  business_owner: "You are the owner of a business account.",
  open_jobs: "There are jobs that are not finished.",
  unsettled_earnings: "There are earnings or cash that have not been settled.",
  open_issue: "There is an open support case.",
  active_sos: "There is an active SOS alert.",
};

const escape = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function privacyPage(contact: { email?: string; phone?: string }) {
  const reach = [
    contact.email && `email <a href="mailto:${escape(contact.email)}">${escape(contact.email)}</a>`,
    contact.phone && `call ${escape(contact.phone)}`,
    "use Support in the app",
  ].filter(Boolean).join(", or ");
  return layout(
    "Privacy policy",
    `<p>Last updated ${UPDATED}</p>
<p>This policy explains what ${BUSINESS} ("Petals", "we") collects through the <b>Petals</b> app for customers, the <b>Petals Partner</b> app for cleaners and our websites, and what we do with it.</p>
<h2>What we collect</h2>
<h3>Everyone</h3>
<ul><li>Name, mobile number and, if you give it, email address.</li><li>Messages sent in the in-app chat, support cases and ratings.</li><li>A notification token for your device, and technical records such as IP address and sign-in times, to run and protect the service.</li></ul>
<h3>Customers</h3>
<ul><li>Home or work addresses, entry instructions such as gate codes, and booking details.</li><li>Your device's location while you use the app, if you allow it, to fill in your address.</li><li>Photos you attach when you report a problem.</li><li>Payment records. Card numbers are entered on our payment provider's page and are not stored by us; we keep the card brand, last four digits and expiry.</li></ul>
<h3>Cleaners (Petals Partner)</h3>
<ul><li>Date of birth, nationality, languages, home area and emergency contact.</li><li>Identity and work documents, a selfie, and before and after photos of jobs.</li><li>Bank account details for payouts, and records of earnings.</li>
<li><b>Precise location, including in the background</b>, while you are online or on a job, even when the app is closed or the screen is locked. We use it to offer you nearby jobs, show our office where on-duty cleaners are, show the customer your arrival, confirm check-in and respond to SOS alerts. Collection stops when you go offline and are not on a job.</li></ul>
<h2>How we use it</h2>
<p>To create and secure accounts, arrange and carry out bookings, take payments and pay cleaners, send codes and notifications, check cleaner applications, handle problems and safety incidents, and meet tax and legal duties.</p>
<h2>Who sees it</h2>
<p>A customer and the assigned cleaner see what they need for the job, such as first name, the address and entry instructions, chat, and the cleaner's location on the way. We use service providers that process data for us: Microsoft Azure (hosting), Stripe (payments), Quo (text messages), Expo and Google (notifications, maps and travel times) and our email provider. We may disclose information when the law requires it.</p>
<p><b>We do not sell your personal information, share it for advertising, or show ads.</b></p>
<h2>How long we keep it</h2>
<p>We keep account information while the account is open. When an account is deleted we remove your sign-in, name, phone, email, saved addresses, saved cards, documents, bank details and off-job location history. Bookings, payments, invoices, ratings, support cases and location recorded during a job are kept for as long as tax, legal and dispute rules require.</p>
<h2>Security</h2>
<p>Data is encrypted in transit, bank account numbers are also encrypted where they are stored, and access is limited to staff who need it. No system is completely secure.</p>
<h2>Your choices and rights</h2>
<p>You can edit your details in the app, turn off location or notifications in your phone's settings (some features will stop working), and <a href="/delete-account">delete your account</a>. California residents may ask to know, correct or delete their personal information and will not be treated differently for asking.</p>
<h2>Children</h2>
<p>Our services are for adults. We do not knowingly collect information from anyone under 18.</p>
<h2>Changes and contact</h2>
<p>We will post changes on this page. For privacy questions or requests, ${reach}.</p>
<p>${BUSINESS}, Los Angeles, California</p>`,
  );
}

const roleSelect = `<label>Account<select name="role"><option value="customer">Petals (customer)</option><option value="partner">Petals Partner (cleaner)</option></select></label>`;

function startForm(error = "") {
  return layout(
    "Delete your account",
    `<p>This deletes your ${BUSINESS} account and its personal data. You can also do it in the app: Account (or Profile), then Delete account.</p>
<p><b>Removed:</b> sign-in, name, phone, email, saved addresses and cards, cleaner documents, bank details and off-job location history.<br>
<b>Kept:</b> booking, payment, invoice, rating and support records required for tax and disputes (see the <a href="/privacy">privacy policy</a>).</p>
${error && `<p class="err">${escape(error)}</p>`}
<form method="post" action="/delete-account">${roleSelect}
<label>Mobile number on the account<input name="phone" type="tel" autocomplete="tel" required></label>
<button>Text me a code</button></form>`,
  );
}

function codeForm(phone: string, role: string, error = "") {
  return layout(
    "Enter your code",
    `<p>We texted a 6-digit code to ${escape(phone)}.</p>${error && `<p class="err">${escape(error)}</p>`}
<form method="post" action="/delete-account/confirm"><input type="hidden" name="phone" value="${escape(phone)}"><input type="hidden" name="role" value="${escape(role)}">
<label>Code<input name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" required></label>
<p>Deleting cannot be undone.</p><button class="danger">Delete my account</button></form>
<p><a href="/delete-account">Start again</a></p>`,
  );
}

const fields = z.object({ phone: z.string().max(30).default(""), role: z.enum(["customer", "partner"]).default("customer"), code: z.string().max(10).default("") });

export function legalRoutes(ctx: AppContext): Router {
  const r = Router();

  r.get("/privacy", async (_req, res) => {
    const company = await getSetting(ctx, "company");
    res.type("html").send(privacyPage({ email: ctx.config.privacyEmail, phone: company.supportPhone }));
  });

  r.get("/delete-account", (_req, res) => void res.type("html").send(startForm()));

  r.post("/delete-account", async (req, res) => {
    const input = fields.parse(req.body ?? {});
    const phone = normalizePhone(input.phone);
    if (!phone) return void res.status(400).type("html").send(startForm("Enter a valid mobile number."));
    try {
      await requestOtp(ctx, { phone, role: input.role, locale: "en", ip: req.ip });
    } catch (err) {
      if (!(err instanceof AppError)) throw err;
      return void res.status(err.status).type("html").send(startForm(err.message));
    }
    res.type("html").send(codeForm(phone, input.role));
  });

  r.post("/delete-account/confirm", async (req, res) => {
    const { role, code, ...input } = fields.parse(req.body ?? {});
    const phone = normalizePhone(input.phone);
    if (!phone) return void res.status(400).type("html").send(startForm("Enter a valid mobile number."));
    try {
      const { user, isNew } = await verifyOtp(ctx, { phone, role, code: code.trim() });
      if (isNew) {
        // Checking the code creates an account for an unknown number; take it away again.
        await ctx.db.delete(users).where(eq(users.id, user.id));
        return void res.type("html").send(layout("No account found", "<p>There is no account of that type for this number. Nothing was kept.</p>"));
      }
      await deleteAccount(ctx, { id: user.id, role });
    } catch (err) {
      if (!(err instanceof AppError)) throw err;
      const blockers = (err.extra?.details as { blockers?: DeletionBlocker[] } | undefined)?.blockers;
      if (blockers) {
        return void res.status(409).type("html").send(layout("We can't delete the account yet", `<ul>${blockers.map((b) => `<li>${BLOCKERS[b]}</li>`).join("")}</ul><p>Finish these first or contact Support in the app, then <a href="/delete-account">try again</a>.</p>`));
      }
      return void res.status(err.status).type("html").send(codeForm(phone, role, err.message));
    }
    res.type("html").send(layout("Account deleted", "<p>Your account and its personal data have been deleted.</p>"));
  });

  return r;
}

function layout(title: string, body: string) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title} · Petals</title>
<style>body{font-family:system-ui,sans-serif;background:#FAFAF7;color:#14201F;margin:0;padding:24px;line-height:1.6}
main{max-width:720px;margin:0 auto;background:#fff;border-radius:16px;box-shadow:0 4px 16px rgba(20,32,31,.08);padding:32px}
.brand{color:#0F1F56;font-weight:700;letter-spacing:4px}h1{margin:8px 0 12px}h2{margin:28px 0 8px;font-size:19px}a{color:#0F766E}
label{display:block;font-weight:600;margin-top:14px}input,select{display:block;box-sizing:border-box;width:100%;height:48px;margin-top:6px;padding:0 12px;border:1px solid #C9D1CF;border-radius:10px;font-size:16px}
button{width:100%;height:52px;border:0;border-radius:999px;font-weight:700;font-size:16px;margin-top:18px;background:#0F766E;color:#fff;cursor:pointer}.danger{background:#B91C1C}.err{color:#991B1B;font-weight:600}</style></head>
<body><main><div class="brand">PETALS</div><h1>${title}</h1>${body}</main></body></html>`;
}
