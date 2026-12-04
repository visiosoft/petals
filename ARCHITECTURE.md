# Petals Cleaning — System Architecture (Draft v0.1)

_Source: "Petals Cleaning App Design" canvas + its Engineering Handoff (v1, 29 Nov 2026). Prices, limits and percentages below come from the designs and are still **to be confirmed** by the business. The designs were drawn for the UAE; the product now targets Los Angeles and Orange County, and this document reflects that._

---

## 1. What we are building

| Client | Tech | Users | Key real-time needs |
|---|---|---|---|
| **Customer app** | React Native (Expo), iOS + Android | Households, business accounts | Live partner tracking + ETA, status updates, approve extra charges |
| **Partner app** | React Native (Expo), iOS + Android, dark mode | Cleaners, technicians | Job offers with 30 s countdown, sends live GPS, SOS |
| **Admin web** | React (Vite), desktop-first | Ops, Support, Finance, Super admin | Live ops board (map + kanban, refresh ≤15 s), dispatch, alerts |
| **Backend** | Node.js + Express (TypeScript) | — | WebSockets, job queue, payments, notifications |
| **Database** | PostgreSQL + PostGIS | — | Geo queries (distance, zones, geofence check-in) |

All three apps: **English + Spanish** (decided 1 Dec 2026; the designs show Arabic, which was dropped). 102 screens (53 customer / 33 partner / 16 admin).

---

## 2. Short answer on RabbitMQ

You're right that location needs more than plain REST, but **RabbitMQ isn't the tool for live location.** They do different jobs:

| Need | Right tool | Why |
|---|---|---|
| Live GPS → customer map / admin map | **WebSockets (Socket.IO) + Redis pub/sub** | Data is high-frequency and disposable. Only the latest point matters. A durable queue adds latency and stores millions of messages nobody needs. |
| "Which partners are online and near this job?" | **Redis GEO** (live) + **PostGIS** (history, zones) | `GEOSEARCH` returns partners within 25 km (about 15 miles) in about a millisecond. |
| Durable background work: 30 s offer timeouts, auto-close after 24 h, doc-expiry reminders, push/SMS/WhatsApp, payouts | **A job queue** | It must not be lost and needs retries and delays. |

**Recommendation for v1: Redis + BullMQ for the job queue, not RabbitMQ.** Redis is already needed for sockets and GEO. BullMQ adds delayed jobs (offer timeout, auto-close) and retries with no extra infrastructure. At Los Angeles launch scale (the designs show about 40 partners online and roughly 70 jobs a day), one Redis is plenty.

**When to add RabbitMQ (or SQS, or Kafka):** when you split into separate services that need fan-out events between teams, or you pass about 5,000 concurrent partners. The design below emits domain events through an **outbox table**, so swapping BullMQ for RabbitMQ later is a change to the transport layer, not a rewrite.

---

## 3. System diagram

```mermaid
flowchart LR
  subgraph Clients
    CA[Customer app<br/>React Native]
    PA[Partner app<br/>React Native]
    AW[Admin web<br/>React]
  end

  subgraph Edge
    LB[Load balancer / TLS<br/>sticky sessions for WS]
  end

  subgraph Backend["Node.js (TypeScript)"]
    API[API service<br/>Express REST]
    RT[Realtime service<br/>Socket.IO]
    WK[Worker service<br/>BullMQ consumers]
  end

  subgraph Data
    PG[(PostgreSQL + PostGIS)]
    RD[(Redis<br/>pub/sub · GEO · queues · cache)]
    S3[(Object storage<br/>photos, documents)]
  end

  subgraph External
    PAY[Stripe<br/>cards · Apple Pay · Google Pay · 3DS]
    PUSH[FCM / APNs<br/>via Expo Push]
    MSG[Quo SMS API<br/>+ email]
    VOICE[Masked calling<br/>Twilio Proxy or similar]
    MAPS[Google Maps<br/>geocode · ETA]
  end

  CA & PA & AW --> LB
  LB --> API
  LB --> RT
  API --> PG
  API --> RD
  API --> S3
  RT <--> RD
  WK --> PG
  WK --> RD
  API --> PAY
  PAY -- webhooks --> API
  WK --> PUSH & MSG
  API --> VOICE
  API & WK --> MAPS
```

**Three Node processes, one codebase** (a modular monolith). The API, Realtime and Worker services are the same repo started with different entry points, so each can scale on its own without becoming separate microservices.

---

## 4. Repository layout (monorepo)

```
petals/
├─ apps/
│  ├─ customer/          # Expo React Native
│  ├─ partner/           # Expo React Native (+ background location)
│  ├─ admin/             # React + Vite + React Router + TanStack Query
│  └─ server/
│     ├─ src/
│     │  ├─ entry/api.ts        # Express HTTP
│     │  ├─ entry/realtime.ts   # Socket.IO
│     │  ├─ entry/worker.ts     # BullMQ consumers + cron
│     │  ├─ modules/            # one folder per domain (see §5)
│     │  ├─ db/                 # Prisma or Drizzle schema + migrations
│     │  └─ lib/                # auth, money, i18n, events, logger
├─ packages/
│  ├─ shared/            # TS types, zod schemas, job status machine, price calculator
│  ├─ api-client/        # typed client for all three apps
│  ├─ tokens/            # design tokens → RN theme + CSS variables
│  └─ i18n/              # en / es strings, shared
├─ infra/                # docker-compose (local), IaC (prod)
└─ pnpm-workspace.yaml + turbo.json
```

**Why share `packages/shared`:** the job status machine and the price formula must give identical answers on the phone (preview), in admin (phone booking) and on the server (the price actually charged). Write them once.

Suggested libraries: **TypeScript** everywhere, **Zod** for validation, **Prisma** or **Drizzle** as the ORM (Drizzle handles PostGIS better), **Socket.IO** with the Redis adapter, **BullMQ**, **Pino** for logging, **Sentry** for errors.

---

## 5. Backend modules

| Module | Responsibilities | Screens it serves |
|---|---|---|
| **auth** | Phone + OTP (we generate the code, store only its hash, and send it with Quo SMS; 5-minute expiry, 5 tries) for customers and partners; email + password + 2FA for admin; JWT access tokens + refresh tokens; RBAC roles (ops, support, finance, super_admin) | Onboarding, sign-in, Admin login |
| **catalog & pricing** | Services, add-ons, time rules (off-peak −10%, weekend +10%, seasonal), subscription discounts, price versioning ("changes apply to new bookings only") | Services & pricing, booking flow |
| **booking** | Create, reschedule, cancel (cancellation fee rules), subscriptions (weekly, bi-weekly, monthly), business/invoice accounts | Booking flow, Bookings, Phone booking |
| **dispatch** | Auto-assign ranking, sequential offers with timeout, manual assign, broadcast, Unassigned queue + alert | Dispatch, Job offer, Live ops |
| **tracking** | Partner online/offline, live location, ETA, geofence check-in, late detection | Customer tracking, Partner trip, Live ops map |
| **job execution** | Checklist by room, before/after photos, extra-charge requests + customer approval, mark complete, auto-close after 24 h | Partner on job, Completion flow |
| **payments** | **Pay in advance.** Two ways to pay: Stripe online (card, Apple Pay, Google Pay, 3DS) or admin **Mark as paid** (cash or bank transfer). Unpaid bookings expire; refunds with role limits; invoices for business accounts; no sales tax | Checkout, Phone booking, Booking detail, Finance |
| **wallet & promotions** | Credits (e.g. $15 lateness credit), promo codes, rewards, referral | Wallet, Promotions |
| **partners** | Sign-up, document KYC, approval queue, document expiry (reminders at 30/14/3 days, pause on expiry), availability, tiers (Silver/Gold) | Partner sign-up, Approval queue, Partner detail |
| **payouts** | Earnings ledger (job pay + 100% of tips). **Admin pays cleaners manually** from the Finance screen: sees each cleaner's balance, transfers the money outside the system, then records the payout with its bank reference. No automatic payouts | Earnings (partner sees balance + payout history), Finance |
| **support** | Issues, disputes, evidence, SOS events, ratings | Issues, Support & disputes |
| **notifications** | Push (Expo), SMS (**Quo**), email; templates in English and Spanish. SMS sits behind an `SmsProvider` interface so another provider can be swapped in (see §10.3) | Everywhere |
| **comms** | Masked calls and chat between customer and partner (number hidden) | Partner job detail |
| **reports & audit** | KPIs, exports, an append-only audit log for every admin action | Overview, Reports, Settings |

---

## 6. Live location and real-time design

### 6.1 Flow

```mermaid
sequenceDiagram
  participant P as Partner app
  participant RT as Realtime (Socket.IO)
  participant R as Redis
  participant W as Worker
  participant DB as Postgres
  participant C as Customer app
  participant A as Admin web

  P->>RT: loc {lat,lng,heading,speed,acc,ts} every 5 s (on a job) / 60 s (idle online)
  RT->>RT: auth check · drop if accuracy > 50 m or out of order
  RT->>R: GEOADD partners:online · HSET partner:{id}:loc (TTL 2 min)
  alt job status = On the Way
    RT-->>C: emit to room job:{jobId} (ETA, position)
  end
  RT->>R: buffer for admin zone room (sent every 15 s)
  R-->>A: zone:{zoneId} batch of positions
  RT->>W: every 30 s: queue sample for history
  W->>DB: INSERT location_pings (partitioned by day)
  W->>W: late check: ETA > booked start + 5 min → alert + notify customer
```

### 6.2 Rules

- **Privacy (from the design):** the customer sees the partner's location **only from Start trip until check-in**. The server enforces this; the app does not decide. The `job:{id}` room exists only in that window.
- **Check-in:** the server compares the partner's GPS with the address using PostGIS `ST_DWithin(address_point, partner_point, 100 m)`. The design shows a match within 18 m. A failed match lets the partner check in with a reason, which ops reviews.
- **Rooms:** `job:{id}` (customer + assigned partners), `partner:{id}` (offers, private), `ops:zone:{zone}` and `ops:all` (admins, filtered by role).
- **Background GPS on mobile:** use `react-native-background-geolocation` (Transistor Software; needs a paid licence for Android release builds) or `expo-location` with `TaskManager`. Send over the socket while the app is in the foreground. In the background, POST batches to `/v1/partner/locations` because sockets get killed.
- **Scaling:** the Socket.IO Redis adapter lets you run N realtime nodes behind a load balancer with sticky sessions.
- **History retention:** `location_pings` partitioned by day and kept for 90 days, as dispute evidence. Delete with a scheduled job.

### 6.3 Other real-time events (same socket)

`job.status_changed`, `job.offer` / `job.offer_expired`, `job.eta_updated`, `job.extra_charge_requested`, `job.extra_charge_decided`, `sos.raised`, `ops.alert` (unassigned, late, over time, SOS, approval waiting).

Every event is written first to an **`outbox`** table in the same DB transaction as the state change. A relay then publishes it to Redis and BullMQ. This way you never notify about a change that rolled back, and you never miss one that committed.

---

## 7. Dispatch engine

The settings come from the Admin › Dispatch screen and are stored in the `dispatch_rules` table, editable by admins.

1. **Trigger:** the booking reaches **Confirmed** and `start_time − now ≤ assign_window` (24 h), or ops presses Auto-assign.
2. **Candidates:** Redis `GEOSEARCH partners:online` within 25 km (about 15 miles) (for future jobs, use the partners' home or base location from PostGIS). Then filter by skills, documents valid, not suspended, and calendar free for the whole slot plus travel time.
3. **Score** = 0.40·distance + 0.30·rating + 0.20·availability fit + 0.10·customer favourite. Each part is normalised to 0–1.
4. **Offer** to the top 1 partner. A BullMQ **delayed job** fires after 30 s. If it is not accepted, mark the offer expired and offer the next partner.
5. After **5 declines or expiries**, the job goes to the **Unassigned** column and an `ops.alert` is raised.
6. **Accept** is a single DB transaction: `UPDATE job_offers … WHERE status='pending'` plus a row lock on the booking. This prevents double assignment if two partners tap at once, which matters for broadcast mode and multi-cleaner jobs.
7. Jobs needing several cleaners (e.g. "2 cleaners") create one `job_assignment` row per slot, each filled separately.

---

## 8. Job status machine

Defined once in `packages/shared/status.ts` and enforced on the server. Every change is written to `booking_status_history`.

```mermaid
stateDiagram-v2
  [*] --> Requested
  Requested --> Confirmed: payment authorized / invoice account
  Requested --> Cancelled
  Confirmed --> PartnerAssigned: dispatch
  Confirmed --> Rescheduled
  Confirmed --> Cancelled
  PartnerAssigned --> OnTheWay: partner taps Start trip
  PartnerAssigned --> Rescheduled
  PartnerAssigned --> Cancelled
  Rescheduled --> PartnerAssigned
  OnTheWay --> Arrived: check-in + GPS match
  Arrived --> InProgress: first before-photo
  InProgress --> Completed: all tasks + photos
  Completed --> Closed: customer confirms or 24 h pass
  Completed --> Disputed: customer reports issue
  Disputed --> Closed: resolved
  Closed --> [*]
  Cancelled --> [*]
```

The 24 h auto-close is a BullMQ delayed job scheduled when the booking reaches Completed. It is removed if the customer confirms or disputes first.

---

## 9. Database (PostgreSQL + PostGIS)

**Conventions:** UUID primary keys; money stored as **integer US cents** (columns are still named `*_fils`) in `bigint` columns, never floats; `timestamptz` everywhere, stored in UTC and shown in America/Los_Angeles; customer-facing text stored in both languages as `name_en` / `name_es` columns; soft delete only where needed for audit.

### Core tables

```
users                (id, role[customer|partner|admin], phone, email, name, locale, status)
customer_profiles    (user_id, default_address_id, wallet_balance_fils, tier)
business_accounts    (id, name, tax_id_ein, billing_terms, credit_limit_fils)
business_members     (business_id, user_id, role)
addresses            (id, user_id, label, building, street, area, zone_id, location GEOGRAPHY(Point), notes, gate_code_enc)
zones                (id, name_en, name_es, boundary GEOGRAPHY(Polygon))   -- Santa Monica, Pasadena, Irvine...

partners             (user_id, type[cleaner|technician], tier, rating_avg, jobs_done, status[pending|approved|suspended], home_location GEOGRAPHY)
partner_skills       (partner_id, service_id)
partner_documents    (id, partner_id, type[id_front|id_back|work_authorization|...], file_key, expires_on, status)
partner_availability (partner_id, weekday, start_time, end_time) + partner_time_off

services             (id, category[home|business], name_en, name_es, rate_fils_per_hr, supplies_fils_per_hr, min_hrs, max_hrs, partner_pay_fils_per_hr, active)
service_price_versions (id, service_id, effective_from, snapshot JSONB)    -- "changes apply to new bookings only"
addons               (id, service_id, name_en, name_es, price_fils, extra_minutes)
time_rules           (id, service_id, kind, days, start_time, end_time, pct_change, season_from, season_to)
subscription_plans   (id, frequency, discount_pct)
promotions           (id, code, type, value, limits, valid_from, valid_to)

bookings             (id, ref 'PC-20422', customer_id, business_id, address_id, service_id, price_version_id,
                      start_at, duration_min, cleaners_needed, bring_supplies, status, subscription_id,
                      subtotal_fils, discount_fils, vat_fils, total_fils, notes, created_by[customer|admin])
booking_addons       (booking_id, addon_id, price_fils)
booking_status_history (booking_id, from, to, actor_id, actor_role, reason, at)
subscriptions        (id, customer_id, plan_id, template JSONB, next_run_at, status)

job_assignments      (id, booking_id, slot_no, partner_id, assigned_by, assigned_at, started_trip_at, checked_in_at, check_in_point GEOGRAPHY, completed_at)
job_offers           (id, booking_id, slot_no, partner_id, score, sent_at, expires_at, status[pending|accepted|declined|expired])
checklist_items      (id, booking_id, room, task, done_by, done_at)
job_photos           (id, booking_id, kind[before|after|evidence], room, file_key, taken_at, location GEOGRAPHY)
extra_charges        (id, booking_id, addon_id, requested_by, amount_fils, status[pending|approved|rejected], decided_at)

location_pings       (partner_id, booking_id, point GEOGRAPHY, accuracy_m, speed, heading, recorded_at)   -- PARTITION BY RANGE (recorded_at)

payments             (id, booking_id, extra_charge_id, method[stripe|cash|bank_transfer|invoice], kind[charge|refund],
                      amount_fils, status[pending|succeeded|failed|refunded], stripe_payment_intent_id, stripe_event_id UNIQUE,
                      manual_reference, proof_file_key, recorded_by_admin_id, note, raw JSONB, created_at)
payment_methods      (id, user_id, stripe_customer_id, stripe_payment_method_id, brand, last4, exp)   -- saved cards
invoices             (id, business_id, period, total_fils, vat_fils, status, pdf_key)
ledger_entries       (id, account[customer_wallet|partner_earnings|platform_revenue|tax_payable|...], owner_id, booking_id, amount_fils, direction, created_at)  -- double-entry
partner_bank_accounts(partner_id, account_name, routing_account_enc, bank_name, verified_by, verified_at)
payouts              (id, partner_id, amount_fils, covers_from, covers_to, method[bank_transfer|cash], bank_reference,
                      proof_file_key, paid_by_admin_id, paid_at, note)         -- recorded manually by admin
payout_items         (payout_id, ledger_entry_id)                               -- which earnings this payout settled

ratings              (booking_id, partner_id, stars, comment, tip_fils)
issues               (id, booking_id, type, description, status, resolution, refund_fils, assigned_to)
sos_events           (id, partner_id, booking_id, point, status, handled_by)
notifications        (id, user_id, channel, template, payload, status, sent_at)
message_templates    (id, key, channel, body_en, body_es)
admin_roles / permissions, refund_limits (role, max_fils)
dispatch_rules       (offer_timeout_s, offers_at_once, max_km, assign_window_h, weights JSONB, max_offers)
audit_log            (id, actor_id, action, entity, entity_id, before JSONB, after JSONB, ip, at)
outbox               (id, topic, payload JSONB, created_at, published_at)
```

Key indexes: GIST indexes on every `GEOGRAPHY` column; `bookings (status, start_at)`; `bookings (customer_id, start_at desc)`; `job_offers (partner_id, status)`; partial index `WHERE status='pending'` on offers.

---

## 10. Payments and money

**Decision: every booking is paid in advance.** A booking becomes **Confirmed** only once it is paid. It can be paid by Stripe, or an admin can mark it as paid.

### 10.1 Customer pays online (Stripe)

```mermaid
sequenceDiagram
  participant C as Customer app
  participant API as API
  participant S as Stripe
  C->>API: POST /bookings (service, slot, add-ons, promo)
  API->>API: price with shared calculator · hold slot · status Requested
  API->>S: create PaymentIntent (amount = total, currency usd, metadata.booking_id, capture now)
  API-->>C: client_secret + booking id
  C->>S: Stripe PaymentSheet (card / Apple Pay / Google Pay, 3DS if asked)
  S-->>API: webhook payment_intent.succeeded
  API->>API: record payment · status → Confirmed · queue dispatch · notify
  API-->>C: socket job.status_changed (Confirmed)
```

- **SDKs:** `@stripe/stripe-react-native` (PaymentSheet handles cards, Apple Pay, Google Pay and 3DS) in the customer app; the `stripe` Node SDK on the server. Stripe Customer objects are used so cards can be saved for repeat bookings and subscriptions.
- **Webhooks are the only source of truth.** The app's "success" screen just waits for the socket event. Webhooks are verified by signature and are idempotent (unique `stripe_event_id`). Events handled: `payment_intent.succeeded`, `payment_intent.payment_failed`, `charge.refunded`, `charge.dispute.created`.
- **Unpaid holds:** a Requested booking holds the time slot for **15 minutes**. A BullMQ delayed job cancels it and frees the slot if it is still unpaid by then.
- **Subscriptions:** each visit is charged off-session to the saved card **48 hours before** the visit. If the charge fails, the customer is notified and has until 24 hours before to pay, otherwise the visit is cancelled.

### 10.2 Admin marks as paid

For phone bookings, cash, bank transfer and business accounts.

- On Booking detail or Phone booking, a **Mark as paid** button opens a form with method (cash, bank transfer, invoice), amount, reference number, an optional photo of the receipt, and a note.
- Only roles with the `payments.mark_paid` permission can use it (default: Finance, Super admin; Ops optional). Every use is written to `audit_log` with the admin's id.
- It creates a `payments` row with `method = cash|bank_transfer|invoice`, then moves the booking to **Confirmed**, exactly like the Stripe path.
- **Business accounts on invoice** can be confirmed on credit (within their credit limit) and marked paid when the invoice is settled. Remove this option if you want *every* booking paid first.

### 10.3 Extra charges, refunds and cancellations

- **Extra charges** (e.g. an AC gas top-up) must be **paid before the work starts**. The partner requests it, the customer approves it in the app and pays it with the saved card or a new PaymentSheet, or an admin marks it paid.
- **Refunds:** Stripe payments are refunded through the Stripe Refund API. Cash and bank-transfer payments are refunded by hand and recorded with a reference. Refunds are capped by role: Ops ≤ $100, Support ≤ $250, Finance and Super admin unlimited.
- **Cancellation fees** are deducted from the advance payment, and the rest is refunded automatically. You no longer have to chase the customer for a fee.

### 10.4 SMS with Quo

- `SmsProvider` interface → `QuoSmsProvider` (REST `POST /v1/messages` with an API key, from a Quo number in your workspace). Used for OTP codes, booking confirmations, "cleaner on the way", and reminders.
- ⚠️ **Register before going live.** US carriers block business texts from unregistered numbers (A2P 10DLC). **First task:** complete the registration in Quo and send test OTPs to numbers on several carriers. If delivery is poor, swap in another provider (such as Twilio) behind the same interface, with no other code changes.

### 10.5 Paying cleaners (manual, by admin)

- When a job is **Closed**, the ledger credits the cleaner: hourly pay × hours + add-on share + 100% of tips. Cancellation compensation, if any, is credited too.
- **Admin › Finance › Partner payouts** lists each cleaner's unpaid balance and the jobs it covers. The admin sends the bank transfer outside the system, then clicks **Record payout**: amount, bank account on file, bank reference, optional proof file. This closes those ledger entries and notifies the cleaner by push and SMS.
- The cleaner's **Earnings** screen shows completed jobs, unpaid balance and payout history. The "instant payout" button in the design is **removed** for now.
- Bank details (routing and account numbers) are encrypted, and only Finance and Super admin can view or record payouts.

### 10.6 Price formula and ledger

- **Price formula** (shared package): `rate × cleaners × hours + supplies × hours + add-ons − discounts`, then tax on the discounted total (`VAT_RATE_BPS`, currently zero: cleaning services are generally not subject to California sales tax). Discounts apply to the cleaning rate only. Round once, at the end.
- **Webhooks** are idempotent (keyed on the provider event id) and drive payment status. Never trust the client's word that a payment succeeded.
- **Ledger:** every money movement (charge, tax, partner earning, tip, cancellation fee, credit, payout) is a double-entry `ledger_entries` row. Balances are derived from it, which keeps finance reports and payouts auditable.

---

## 11. Security, privacy and compliance

- JWT access tokens (15 min) + rotating refresh tokens kept in Keychain/Keystore (mobile) and httpOnly cookies (admin). Admin requires 2FA.
- RBAC on every admin endpoint; every admin write goes to `audit_log`.
- Phone numbers are masked between customer and partner (proxy calling). Gate codes and access notes are encrypted at rest and shown to the partner only once assigned and within a time window.
- Photos and documents go into private storage with **presigned upload/download URLs** that expire in minutes.
- Rate limits on OTP and login; device binding for partners.
- **California privacy (CCPA/CPRA):** host in a US region (e.g. AWS `us-west-1` or `us-west-2`) and set retention for location data and documents.
- SOS: a high-priority alert to ops through socket, push and SMS, with the partner's current location attached.

---

## 12. Infrastructure

| Stage | Setup |
|---|---|
| **Local** | `docker-compose`: Postgres (postgis image), Redis, MinIO (S3-compatible), Mailpit. Expo Go / dev builds for the mobile apps. |
| **Staging / Prod** | Containers (AWS ECS Fargate, or Render/Railway to start) running `api`, `realtime`, `worker` · managed Postgres (RDS) · managed Redis (ElastiCache) · S3 + CloudFront · admin web on S3/CloudFront or Vercel |
| **Mobile delivery** | Expo EAS Build + EAS Update (OTA JavaScript fixes) · store releases for native changes |
| **Observability** | Sentry (all apps), OpenTelemetry traces, Pino logs → CloudWatch/Grafana, uptime checks, BullMQ dashboard |
| **CI/CD** | GitHub Actions: lint, typecheck, test, DB migrations, deploy per app (Turborepo only rebuilds what changed) |

---

## 13. Open questions for the business (from handoff §6)

**Decided (1 Dec 2026):** payment in advance through Stripe, or an admin marks it as paid · SMS through Quo · cleaners paid manually by admin.

Still open:
1. Cancellation fees: $20 within 24 h; 50% once the partner is on the way; free + $15 credit if the partner is 30+ min late. Confirm.
2. Partner pay: $28/hr home cleaning (check against California wage and worker-classification rules). How often does admin pay out (weekly)? Is there a minimum balance?
3. Can business accounts book on credit and pay by invoice, or must they also pay first?
4. Who may **Mark as paid**: Finance + Super admin only, or Ops too?
5. Quo: is the number registered for A2P 10DLC and delivering reliably? (Test first, see §10.4.)
6. Should dispatch use live position for jobs starting within 2 h and home base for later jobs? (Assumed yes.)
7. Launch zones: the 14 seeded Los Angeles and Orange County zones, or fewer?

---

## 14. Build phases

| Phase | Scope | Outcome |
|---|---|---|
| **0 · Foundation** (1–2 wks) | Monorepo, tokens, English + Spanish, **Quo SMS delivery test**, auth (OTP via Quo + admin 2FA), CI, docker-compose, DB schema v1 | Everyone can log in on all 3 apps |
| **1 · Book it** | Catalog + pricing engine, address + zones, booking flow, **Stripe PaymentSheet + webhooks**, **admin Mark as paid**, unpaid-hold expiry, admin bookings table + phone booking | A customer can book and pay in advance |
| **2 · Do it** | Partner sign-up + documents + approval, manual dispatch, job offers, status machine, checklist + photos, completion, auto-close | A job can be done end to end |
| **3 · Live** | Socket.IO, live location, customer tracking, check-in geofence, admin live ops board, alerts, auto-dispatch engine, SOS | Real-time operations |
| **4 · Money & care** | Refunds (Stripe + manual), cancellations, ledger, **admin manual payouts + cleaner earnings screen**, wallet/promos, issues & disputes, ratings & tips, masked calls | Ready for paying customers |
| **5 · Grow** | Subscriptions, business accounts + invoices, rewards, reports, broadcasts, full Spanish copy review | Feature-complete v1 |

---

## 15. Implementation notes (1 Dec 2026)

Where the build differs from the plan above, and why. All are swappable later without changing the apps.

| Plan | Built | Why / when to change |
|---|---|---|
| BullMQ on Redis for background jobs | **Postgres job table** (`jobs`) claimed with `FOR UPDATE SKIP LOCKED`; worker runs inside the API (`RUN_WORKER=true`) or as `pnpm --filter @petals/server worker` | One less service to run. Handles offer timeouts, holds, auto-close, reminders and pushes at launch scale. Move to BullMQ/RabbitMQ only if job volume needs it. |
| Socket.IO with the Redis adapter | **Socket.IO in the API process** | Fine for one server. Add `@socket.io/redis-adapter` when running more than one API instance. |
| PostGIS for distance and geofences | **Latitude/longitude columns + haversine in code**; zones are centre + radius | Exact enough for one city and a few hundred partners. Switch to PostGIS (`postgis/postgis` image is already in docker-compose) when partners or zones grow. |
| Stripe PaymentSheet in the apps | **Stripe Checkout (hosted page)**, opened from the apps and texted as a link for phone bookings | Works in Expo Go, supports cards, Apple Pay, Google Pay and 3-D Secure, and the same page serves SMS payment links. Saved cards are charged off-session for subscription visits. Without Stripe keys a local test page stands in. |
| S3 for photos and documents | **Local disk behind a `Storage` interface**, served through signed, expiring links | Implement the same interface for S3 before going live. |
| Background location on the partner app | **Foreground location** (every ~5 s while the app is open) | Background tracking needs a development build (`expo-task-manager`); add it with the first EAS build. |
| Arabic + English | **English + Spanish** | Business decision, 1 Dec 2026. |
| Instant payouts | **Removed**; Finance records manual payouts | Business decision, 1 Dec 2026. |
