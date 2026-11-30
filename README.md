# Petals Cleaning

Home and office cleaning marketplace for the UAE: a **Customer app** and a **Partner (cleaner) app** in React Native, an **Admin web** in React, and a **Node.js + Express API** on PostgreSQL. English and Spanish.

See [ARCHITECTURE.md](ARCHITECTURE.md) for the full design and build phases.

## Status: Phase 0 (foundation)

| Done | What |
|---|---|
| ✅ | Monorepo (pnpm + Turborepo), shared TypeScript packages |
| ✅ | Design tokens, English and Spanish (follows the phone/browser language; switch on every screen) |
| ✅ | Job status machine and price calculator (shared, tested) |
| ✅ | API: phone + SMS code sign-in, refresh tokens with reuse detection, admin email + password + authenticator (2FA) |
| ✅ | SMS through Quo (or printed to the terminal in development) |
| ✅ | Admin web: sign-in, 2FA setup with QR code, navigation shell |
| ✅ | Customer and Partner apps: phone sign-in, session kept in Keychain/Keystore, language switch, dark mode (Partner) |
| ⏳ | **Check Quo delivers to UAE numbers** (`pnpm sms:test`, below) |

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
infra/        docker-compose (Postgres + PostGIS, Redis) for later phases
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

### 2. First admin

```powershell
pnpm seed:admin --email you@company.ae --name "Your Name"
```

This prints a temporary password once. On first sign-in, the admin web shows a QR code to scan with an authenticator app (Google Authenticator, Microsoft Authenticator, 1Password…).

### 3. Admin web

```powershell
pnpm dev:admin
```

Open http://localhost:5173. In development, Vite forwards `/v1` to the API on port 4000.

### 4. Mobile apps

```powershell
pnpm dev:customer
pnpm dev:partner
```

Scan the QR code with **Expo Go** on a phone on the same Wi-Fi. The app finds the API on your computer automatically (port 4000). You may need to allow Node through Windows Firewall. In development the code is filled in for you.

## Quo SMS

1. In Quo: Settings → API → create a key. International messaging must be enabled on your Quo number, and API messaging needs prepaid credits.
2. In `apps/server/.env`: `SMS_PROVIDER=quo`, `QUO_API_KEY=…`, `QUO_FROM=` your Quo number (`+1…`) or its id (`PN…`).
3. **Test UAE delivery before relying on it:**

   ```powershell
   pnpm sms:test +971501234567
   ```

   Try du and e& numbers. Check that it arrives, how long it takes, and what sender is shown. If delivery is poor, add another provider in `apps/server/src/sms/index.ts` (the `SmsProvider` interface) and switch `SMS_PROVIDER`.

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
