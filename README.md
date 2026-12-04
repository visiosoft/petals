# Petals Cleaning

Home and office cleaning marketplace for the US (Los Angeles and Orange County): a **Customer app** and a **Partner (cleaner) app** in React Native, an **Admin web** in React, and a **Node.js + Express API** on PostgreSQL. English and Spanish. Prices are in US dollars, times are California time, and no sales tax is charged.

See [ARCHITECTURE.md](ARCHITECTURE.md) for the full design and build phases.

## Status

All five build phases are in place: server, admin web, customer app and partner app. See [ARCHITECTURE.md §15](ARCHITECTURE.md) for how the build differs from the original plan.

| Phase | What works |
|---|---|
| 0 · Foundation | Monorepo, shared packages, English + Spanish, phone + SMS-code sign-in, admin email + password + authenticator (2FA) |
| 1 · Book it | Catalog and price list, live price quote (same formula everywhere), time-slot availability, addresses, booking flow, **pay in advance** by Stripe Checkout or wallet, unpaid bookings released after 15 min, admin **phone booking** with payment link / cash / invoice, admin **Mark as paid** |
| 2 · Do it | Partner sign-up (7 steps, documents, bank routing-number check, training quiz) and approval queue, dispatch (ranked offers, 30 s timeout, broadcast, manual assign), job flow (start trip, check-in with GPS match, before/after photos, checklist, extra charges approved by the customer, complete), 24 h auto-close |
| 3 · Live | Live updates over WebSockets, partner live location shared only from Start trip to check-in, late alerts, live operations board, SOS |
| 4 · Money & care | Cancellation fees, refunds (Ops ≤ $100, Support ≤ $250), wallet, promo codes, referrals, ratings and tips (100 % to the partner), issues and disputes with resolution choices, partner deductions, **manual payouts** recorded by Finance |
| 5 · Grow | Subscriptions (weekly / every 2 weeks / monthly, charged 48 h before each visit), business accounts (sites, team roles, contracts, monthly invoices), reports, broadcasts |
| ⏳ | **Check Quo delivers to US numbers** (A2P 10DLC registration) (`pnpm sms:test`), add Stripe test keys, and have a Spanish speaker review the copy |

## Layout

```
apps/
  server/     Express API (TypeScript, Drizzle ORM, PostgreSQL)
  admin/      Admin web (React + Vite)
  customer/   Customer app (Expo SDK 58, Expo Router)
  partner/    Partner app (Expo SDK 58, Expo Router)
packages/
  shared/     Job statuses, pricing, phone helpers, roles, request schemas
  api-client/ Typed API client used by all three apps
  mobile/     Sign-in screens and providers shared by both mobile apps
  i18n/       English + Spanish strings
  tokens/     Design tokens (colors, type, spacing)
infra/        docker-compose (Postgres + PostGIS, Redis) for production-like local runs
docs/         API.md (every endpoint) and design-screens.md (text of every designed screen)
```

## Getting started

Needs **Node 24** (Expo SDK 58 requires Node 22.13+). With nvm-windows:

```powershell
nvm use 24
corepack enable   # or: npm i -g pnpm@9
pnpm install
```

### 1. API

```powershell
copy apps\server\.env.example apps\server\.env
pnpm dev:server
```

With `DATABASE_URL` empty, the server starts an embedded Postgres in `apps/server/.data/`, so nothing else needs installing. With `SMS_PROVIDER=console`, sign-in codes are printed in this terminal instead of texted.

### 2. Demo data (optional)

With the API running, load sample partners, customers, bookings and a business account:

```powershell
Invoke-RestMethod -Method Post http://localhost:4000/dev/seed-demo
```

Demo phone numbers (the sign-in code is printed in the API terminal):

| Who | Phone |
|---|---|
| Customer · Maria | +1 (310) 555-0101 |
| Customer · James | +1 (310) 555-0102 |
| Business owner · Daniel | +1 (310) 555-0103 |
| Partner · Sofia (cleaner) | +1 (310) 555-0201 |
| Partner · Grace (cleaner) | +1 (310) 555-0202 |
| Partner · Joseph (AC technician) | +1 (310) 555-0203 |

To start over, stop the API and delete `apps/server/.data/`.

Only one process can use the embedded database at a time. A second API or script stops with a message saying so; stop the API before running database scripts such as `seed:admin`.

### 3. First admin

```powershell
pnpm seed:admin --email you@company.com --name "Your Name"
```

This prints a temporary password once. On first sign-in, the admin web shows a QR code to scan with an authenticator app (Google Authenticator, Microsoft Authenticator, 1Password…).

### 4. Admin web

```powershell
pnpm dev:admin
```

Open http://localhost:5173. In development, Vite forwards `/v1` to the API on port 4000.

### 5. Mobile apps

```powershell
pnpm dev:customer
pnpm dev:partner
```

Scan the QR code with **Expo Go** on a phone on the same Wi-Fi. The app finds the API on your computer automatically (port 4000). You may need to allow Node through Windows Firewall. In development the code is filled in for you.

### Troubleshooting

- **Admin sign-in says it can't reach the server, or the browser shows `502 Bad Gateway`:** the API isn't running. Start `pnpm dev:server` in its own terminal and wait for `Petals API listening on http://localhost:4000`.
- **Admin sign-in says "Email or password is wrong":** copy the password from the `ADMIN_SEED_PASSWORD=` line in `apps/server/.env` (only the part after `=`). Five wrong tries lock the account for 15 minutes.
- **Admin account locked, or password forgotten:** stop `pnpm dev:server` (Ctrl+C), run `pnpm admin:reset --email admin@petals.test`, then start the server again. This clears the lock and sets the password to `ADMIN_SEED_PASSWORD` again. Add `--reset-2fa` if the authenticator app was lost.
- **`'"node"' is not recognized` or `Unsupported engine … v20`:** that terminal is on Node 20. Run `nvm use 24` there and start again. Each terminal running a Petals command needs Node 24.

## Payments (Stripe)

Without keys, card payments open a **local test page** (`/dev/pay/…`) with "Pay" and "Simulate a declined card" buttons, so every flow works offline.

To use Stripe test mode:

1. In the Stripe dashboard (test mode), copy the secret key `sk_test_…` into `STRIPE_SECRET_KEY` in `apps/server/.env`.
2. Forward webhooks to your machine with the Stripe CLI and copy the `whsec_…` it prints into `STRIPE_WEBHOOK_SECRET`:

   ```powershell
   stripe listen --forward-to localhost:4000/v1/payments/webhook
   ```

3. Restart the API. Pay with test card `4242 4242 4242 4242`, any future date, any CVC.

Bookings are confirmed only when the webhook reports the payment — never by the app.

## Quo SMS

1. In Quo: Settings → API → create a key. US business texting needs A2P 10DLC registration on your Quo number, and API messaging needs prepaid credits.
2. In `apps/server/.env`: `SMS_PROVIDER=quo`, `QUO_API_KEY=…`, `QUO_FROM=` your Quo number (`+1…`) or its id (`PN…`).
3. **Test delivery before relying on it:**

   ```powershell
   pnpm sms:test +13105550123
   ```

   Try numbers on several carriers. Check that it arrives, how long it takes, and what sender is shown. If delivery is poor, add another provider in `apps/server/src/sms/index.ts` (the `SmsProvider` interface) and switch `SMS_PROVIDER`.

## Checks

```powershell
pnpm test        # shared + server tests
pnpm typecheck   # all packages and apps
```

## Adding or changing text

All wording is in `packages/i18n/src/index.ts`. Add the English line to `en`; TypeScript then refuses to build until the Spanish line exists in `es`.

## Database changes

Edit `apps/server/src/db/schema.ts`, then:

```powershell
pnpm db:generate   # writes a SQL migration to apps/server/drizzle/
```

Migrations run automatically when the server starts.
