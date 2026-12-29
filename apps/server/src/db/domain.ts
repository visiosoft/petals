/**
 * Business tables for Phases 1–5 (ARCHITECTURE.md §9).
 * Money: integer cents (columns are named *_fils from the first build). Times: timestamptz (UTC), shown in America/Los_Angeles.
 * Coordinates: plain latitude/longitude columns; distances are computed in code
 * (fine for one city — switch to PostGIS if the partner count grows large).
 */
import { sql } from "drizzle-orm";
import {
  boolean,
  date,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgEnum,
  pgSequence,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { JOB_STATUSES } from "@petals/shared";
import { users } from "./schema";

const ts = (name?: string) => (name ? timestamp(name, { withTimezone: true }) : timestamp({ withTimezone: true }));
const created = { createdAt: ts().notNull().defaultNow() };
const timestamps = { ...created, updatedAt: ts().notNull().defaultNow().$onUpdate(() => new Date()) };
const userRef = () => uuid().references(() => users.id);

// ── Enums ─────────────────────────────────────────────────────────────────────
export const jobStatus = pgEnum("job_status", JOB_STATUSES);
export const serviceCategory = pgEnum("service_category", ["home", "business"]);
export const pricingModel = pgEnum("pricing_model", ["hourly", "per_unit"]);
export const paymentMethod = pgEnum("payment_method", ["card", "cash", "bank_transfer", "invoice", "wallet"]);
export const paymentStatus = pgEnum("payment_status", ["unpaid", "paid", "partially_refunded", "refunded"]);
export const paymentKind = pgEnum("payment_kind", ["charge", "refund"]);
export const paymentState = pgEnum("payment_state", ["pending", "succeeded", "failed", "cancelled"]);
export const offerStatus = pgEnum("offer_status", ["pending", "accepted", "declined", "expired", "withdrawn"]);
export const applicationStatus = pgEnum("application_status", ["draft", "submitted", "changes_requested", "approved", "rejected"]);
export const documentStatus = pgEnum("document_status", ["pending", "approved", "rejected"]);
export const issueStatus = pgEnum("issue_status", ["open", "waiting_customer", "resolved", "escalated"]);
export const frequency = pgEnum("frequency", ["weekly", "biweekly", "monthly"]);
export const subscriptionStatus = pgEnum("subscription_status", ["active", "paused", "cancelled"]);

// ── Sequences for human-friendly references ──────────────────────────────────
export const bookingRefSeq = pgSequence("booking_ref_seq", { startWith: 20001 });
export const issueRefSeq = pgSequence("issue_ref_seq", { startWith: 3001 });
export const invoiceRefSeq = pgSequence("invoice_ref_seq", { startWith: 1 });
export const contractRefSeq = pgSequence("contract_ref_seq", { startWith: 101 });
export const partnerRefSeq = pgSequence("partner_ref_seq", { startWith: 301 });

// ── Settings (cancellation policy, dispatch rules, plans, slots…) ───────
export const settings = pgTable("settings", {
  key: text().primaryKey(),
  value: jsonb().notNull(),
  updatedBy: uuid(),
  updatedAt: ts().notNull().defaultNow(),
});

// ── Catalog ──────────────────────────────────────────────────────────────────
export const zones = pgTable("zones", {
  id: uuid().primaryKey().defaultRandom(),
  slug: text().notNull().unique(),
  nameEn: text().notNull(),
  nameEs: text().notNull(),
  lat: doublePrecision().notNull(),
  lng: doublePrecision().notNull(),
  radiusKm: doublePrecision().notNull().default(3),
  active: boolean().notNull().default(true),
  ...timestamps,
});

export const services = pgTable("services", {
  id: uuid().primaryKey().defaultRandom(),
  slug: text().notNull().unique(),
  category: serviceCategory().notNull(),
  nameEn: text().notNull(),
  nameEs: text().notNull(),
  descriptionEn: text().notNull().default(""),
  descriptionEs: text().notNull().default(""),
  pricingModel: pricingModel().notNull().default("hourly"),
  /** hourly: price per cleaner-hour · per_unit: price per unit (e.g. per AC unit). */
  rateFils: integer().notNull(),
  unitLabelEn: text(),
  unitLabelEs: text(),
  minutesPerUnit: integer(),
  suppliesPerHourFils: integer().notNull().default(0),
  minHours: integer().notNull().default(2),
  maxHours: integer().notNull().default(8),
  maxCleaners: integer().notNull().default(4),
  /** hourly: partner pay per hour · per_unit: partner share in basis points of the unit price. */
  partnerPayFils: integer().notNull().default(0),
  partnerShareBps: integer().notNull().default(6000),
  /** [{ room, tasks: [..] }] — copied onto each booking's checklist. */
  checklist: jsonb().notNull().default([]),
  active: boolean().notNull().default(true),
  sortOrder: integer().notNull().default(0),
  ...timestamps,
});

export const addons = pgTable("addons", {
  id: uuid().primaryKey().defaultRandom(),
  serviceId: uuid().notNull().references(() => services.id, { onDelete: "cascade" }),
  nameEn: text().notNull(),
  nameEs: text().notNull(),
  priceFils: integer().notNull(),
  extraMinutes: integer().notNull().default(0),
  partnerShareFils: integer().notNull().default(0),
  /** Extra-charge items technicians may request on site (e.g. gas top-up). */
  onSiteOnly: boolean().notNull().default(false),
  active: boolean().notNull().default(true),
  sortOrder: integer().notNull().default(0),
  ...timestamps,
});

export const timeRules = pgTable("time_rules", {
  id: uuid().primaryKey().defaultRandom(),
  serviceId: uuid().references(() => services.id, { onDelete: "cascade" }),
  name: text().notNull(),
  /** 0 = Sunday … 6 = Saturday. Empty = every day. */
  days: jsonb().$type<number[]>().notNull().default([]),
  startTime: text().notNull(), // "12:00"
  endTime: text().notNull(), // "16:00"
  pctBps: integer().notNull(), // −1000 = −10 %
  seasonFrom: date(),
  seasonTo: date(),
  active: boolean().notNull().default(true),
  ...timestamps,
});

// ── Addresses ────────────────────────────────────────────────────────────────
export const addresses = pgTable(
  "addresses",
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: userRef(),
    businessId: uuid(),
    label: text().notNull().default("Home"),
    line1: text().notNull(),
    area: text().notNull(),
    city: text().notNull().default("Los Angeles"),
    zoneId: uuid().references(() => zones.id),
    lat: doublePrecision().notNull(),
    lng: doublePrecision().notNull(),
    propertyType: text(), // apartment | villa | office | warehouse
    bedrooms: integer(),
    accessNotes: text(),
    isDefault: boolean().notNull().default(false),
    deletedAt: ts(),
    ...timestamps,
  },
  (t) => [index("addresses_user_idx").on(t.userId)],
);

// ── Business accounts ────────────────────────────────────────────────────────
export const businessAccounts = pgTable("business_accounts", {
  id: uuid().primaryKey().defaultRandom(),
  name: text().notNull(),
  trn: text(),
  billingEmail: text(),
  creditLimitFils: integer().notNull().default(0),
  paymentTermsDays: integer().notNull().default(15),
  accountManagerId: uuid(),
  notes: text(),
  ...timestamps,
});

export const businessMembers = pgTable(
  "business_members",
  {
    businessId: uuid().notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
    userId: userRef().notNull(),
    role: text().notNull(), // owner | site_manager | billing
    siteIds: jsonb().$type<string[]>().notNull().default([]),
    ...created,
  },
  (t) => [primaryKey({ columns: [t.businessId, t.userId] })],
);

export const businessInvites = pgTable("business_invites", {
  id: uuid().primaryKey().defaultRandom(),
  businessId: uuid().notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  phone: text().notNull(),
  role: text().notNull(),
  siteIds: jsonb().$type<string[]>().notNull().default([]),
  invitedBy: uuid(),
  acceptedAt: ts(),
  ...created,
});

export const businessSites = pgTable("business_sites", {
  id: uuid().primaryKey().defaultRandom(),
  businessId: uuid().notNull().references(() => businessAccounts.id, { onDelete: "cascade" }),
  name: text().notNull(),
  addressId: uuid().notNull().references(() => addresses.id),
  areaM2: integer(),
  contactName: text(),
  contactPhone: text(),
  ...timestamps,
});

export const contracts = pgTable("contracts", {
  id: uuid().primaryKey().defaultRandom(),
  ref: text().notNull().unique(),
  businessId: uuid().notNull().references(() => businessAccounts.id),
  siteId: uuid().notNull().references(() => businessSites.id),
  serviceId: uuid().notNull().references(() => services.id),
  description: text().notNull(),
  /** { days: number[], startTime: "18:00", durationMin: 180, cleaners: 2, bringSupplies: true } */
  schedule: jsonb().notNull(),
  /** Fixed contract price per visit (invoiced monthly). */
  visitPriceFils: integer().notNull(),
  startsOn: date().notNull(),
  endsOn: date().notNull(),
  status: text().notNull().default("active"), // active | paused | ended
  generatedUntil: date(),
  ...timestamps,
});

// ── Partners ─────────────────────────────────────────────────────────────────
export const partnerProfiles = pgTable(
  "partner_profiles",
  {
    userId: uuid().primaryKey().references(() => users.id, { onDelete: "cascade" }),
    code: text().notNull().unique(), // P-00318
    fullName: text(),
    dateOfBirth: date(),
    nationality: text(),
    languages: jsonb().$type<string[]>().notNull().default([]),
    homeArea: text(),
    homeLat: doublePrecision(),
    homeLng: doublePrecision(),
    /** Service slugs the partner may be offered. */
    skills: jsonb().$type<string[]>().notNull().default([]),
    zoneIds: jsonb().$type<string[]>().notNull().default([]),
    hasTransport: boolean().notNull().default(false),
    tier: text().notNull().default("bronze"), // bronze | silver | gold
    applicationStatus: applicationStatus().notNull().default("draft"),
    reviewNote: text(),
    reviewedBy: uuid(),
    reviewedAt: ts(),
    quizScore: integer(),
    online: boolean().notNull().default(false),
    lastLat: doublePrecision(),
    lastLng: doublePrecision(),
    lastSeenAt: ts(),
    ratingSum: integer().notNull().default(0),
    ratingCount: integer().notNull().default(0),
    jobsDone: integer().notNull().default(0),
    offersReceived: integer().notNull().default(0),
    offersAccepted: integer().notNull().default(0),
    lateArrivals: integer().notNull().default(0),
    /** { days: number[], from: "08:00", to: "20:00", maxJobsPerDay, maxKm, breakMin, autoAccept } */
    availability: jsonb().notNull().default({ days: [0, 1, 2, 3, 4, 5, 6], from: "08:00", to: "20:00", maxJobsPerDay: 3, maxKm: 15, breakMin: 30, autoAccept: false }),
    emergencyContact: text(),
    ...timestamps,
  },
  (t) => [index("partner_profiles_status_idx").on(t.applicationStatus, t.online)],
);

export const partnerDocuments = pgTable(
  "partner_documents",
  {
    id: uuid().primaryKey().defaultRandom(),
    partnerId: uuid().notNull().references(() => users.id, { onDelete: "cascade" }),
    type: text().notNull(), // id_front | id_back | work_authorization | selfie | driving_licence | training
    fileKey: text().notNull(),
    expiresOn: date(),
    status: documentStatus().notNull().default("pending"),
    rejectReason: text(),
    /** Days-before-expiry reminders already sent, e.g. [30, 14]. */
    remindersSent: jsonb().$type<number[]>().notNull().default([]),
    ...timestamps,
  },
  (t) => [index("partner_documents_partner_idx").on(t.partnerId, t.type)],
);

export const partnerBankAccounts = pgTable("partner_bank_accounts", {
  partnerId: uuid().primaryKey().references(() => users.id, { onDelete: "cascade" }),
  holderName: text().notNull(),
  ibanEnc: text().notNull(),
  ibanLast4: text().notNull(),
  bankName: text(),
  ...timestamps,
});

export const partnerTimeOff = pgTable("partner_time_off", {
  id: uuid().primaryKey().defaultRandom(),
  partnerId: uuid().notNull().references(() => users.id, { onDelete: "cascade" }),
  fromDate: date().notNull(),
  toDate: date().notNull(),
  note: text(),
  ...created,
});

export const partnerStrikes = pgTable("partner_strikes", {
  id: uuid().primaryKey().defaultRandom(),
  partnerId: uuid().notNull().references(() => users.id, { onDelete: "cascade" }),
  bookingId: uuid(),
  reason: text().notNull(),
  createdBy: uuid(),
  ...created,
});

/** Free-text staff notes on a customer, partner or business. */
export const staffNotes = pgTable(
  "staff_notes",
  {
    id: uuid().primaryKey().defaultRandom(),
    entity: text().notNull(), // customer | partner | business
    entityId: uuid().notNull(),
    body: text().notNull(),
    authorId: uuid().notNull(),
    ...created,
  },
  (t) => [index("staff_notes_entity_idx").on(t.entity, t.entityId)],
);

export const customerFavourites = pgTable(
  "customer_favourites",
  {
    customerId: userRef().notNull(),
    partnerId: userRef().notNull(),
    ...created,
  },
  (t) => [primaryKey({ columns: [t.customerId, t.partnerId] })],
);

// ── Subscriptions (recurring home cleaning) ─────────────────────────────────
export const subscriptions = pgTable("subscriptions", {
  id: uuid().primaryKey().defaultRandom(),
  customerId: userRef().notNull(),
  serviceId: uuid().notNull().references(() => services.id),
  addressId: uuid().notNull().references(() => addresses.id),
  frequency: frequency().notNull(),
  dayOfWeek: integer().notNull(), // 0 = Sunday
  startTime: text().notNull(), // "10:00"
  durationMin: integer().notNull(),
  cleaners: integer().notNull().default(1),
  bringSupplies: boolean().notNull().default(false),
  addonIds: jsonb().$type<string[]>().notNull().default([]),
  preferredPartnerId: uuid(),
  notes: text(),
  status: subscriptionStatus().notNull().default("active"),
  pausedUntil: date(),
  /** Visits are created as bookings up to this date. */
  generatedUntil: date(),
  ...timestamps,
});

// ── Bookings ─────────────────────────────────────────────────────────────────
export const bookings = pgTable(
  "bookings",
  {
    id: uuid().primaryKey().defaultRandom(),
    ref: text().notNull().unique(), // PC-20418
    customerId: userRef().notNull(),
    businessId: uuid().references(() => businessAccounts.id),
    siteId: uuid().references(() => businessSites.id),
    contractId: uuid().references(() => contracts.id),
    subscriptionId: uuid().references(() => subscriptions.id),
    serviceId: uuid().notNull().references(() => services.id),
    addressId: uuid().notNull().references(() => addresses.id),
    /** Address as it was when booked (addresses can be edited later). */
    addressSnapshot: jsonb().notNull(),
    zoneId: uuid().references(() => zones.id),
    lat: doublePrecision().notNull(),
    lng: doublePrecision().notNull(),
    propertyType: text(),
    bedrooms: integer(),
    bathrooms: integer(),
    /** Interior size in square feet, if the customer or phone agent gave it. */
    sqft: integer(),
    units: integer(),
    cleaners: integer().notNull().default(1),
    durationMin: integer().notNull(),
    startAt: ts().notNull(),
    endAt: ts().notNull(),
    bringSupplies: boolean().notNull().default(false),
    notes: text(),
    status: jobStatus().notNull().default("requested"),
    preferredPartnerId: uuid(),
    /** Full price breakdown (lines, discounts, tax) as charged. */
    price: jsonb().notNull(),
    subtotalFils: integer().notNull(),
    vatFils: integer().notNull(),
    totalFils: integer().notNull(),
    partnerPayFils: integer().notNull().default(0),
    paymentMethod: paymentMethod().notNull().default("card"),
    paymentStatus: paymentStatus().notNull().default("unpaid"),
    paidFils: integer().notNull().default(0),
    refundedFils: integer().notNull().default(0),
    /** Unpaid card bookings are released after this time. */
    holdExpiresAt: ts(),
    promotionId: uuid(),
    /** The affiliate who sent this customer, if any: they earn a commission when the job closes. */
    affiliateId: uuid(),
    createdByRole: text().notNull().default("customer"), // customer | admin | system
    createdById: uuid(),
    cancelledAt: ts(),
    cancelledByRole: text(),
    cancelReason: text(),
    cancelFeeFils: integer().notNull().default(0),
    completedAt: ts(),
    closedAt: ts(),
    lateMinutes: integer(),
    lateCreditGiven: boolean().notNull().default(false),
    /** Business bookings paid by monthly invoice. */
    invoiceId: uuid(),
    ...timestamps,
  },
  (t) => [
    index("bookings_status_start_idx").on(t.status, t.startAt),
    index("bookings_customer_idx").on(t.customerId, t.startAt),
    index("bookings_business_idx").on(t.businessId, t.startAt),
    index("bookings_subscription_idx").on(t.subscriptionId),
  ],
);

export const bookingAddons = pgTable(
  "booking_addons",
  {
    bookingId: uuid().notNull().references(() => bookings.id, { onDelete: "cascade" }),
    addonId: uuid().notNull().references(() => addons.id),
    nameEn: text().notNull(),
    nameEs: text().notNull(),
    priceFils: integer().notNull(),
    extraMinutes: integer().notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.bookingId, t.addonId] })],
);

/**
 * The extra services of a booking that has more than one. The booking's own columns describe the first
 * service and the total length and price; each row here is one more service (position 1, 2…) with its own
 * units or hours, so the whole order still prices, schedules and pays out as a single booking.
 */
export const bookingServices = pgTable(
  "booking_services",
  {
    bookingId: uuid().notNull().references(() => bookings.id, { onDelete: "cascade" }),
    serviceId: uuid().notNull().references(() => services.id),
    position: integer().notNull(),
    nameEn: text().notNull(),
    nameEs: text().notNull(),
    units: integer(),
    durationMin: integer().notNull(),
    bringSupplies: boolean().notNull().default(false),
    subtotalFils: integer().notNull(),
    partnerPayFils: integer().notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.bookingId, t.serviceId] })],
);

export const bookingEvents = pgTable(
  "booking_events",
  {
    id: uuid().primaryKey().defaultRandom(),
    bookingId: uuid().notNull().references(() => bookings.id, { onDelete: "cascade" }),
    /** status_changed | assigned | paid | note | late | photo | extra_charge | refund | rescheduled … */
    type: text().notNull(),
    fromStatus: jobStatus(),
    toStatus: jobStatus(),
    actorId: uuid(),
    actorRole: text(),
    message: text(),
    meta: jsonb(),
    at: ts().notNull().defaultNow(),
  },
  (t) => [index("booking_events_booking_idx").on(t.bookingId, t.at)],
);

export const jobAssignments = pgTable(
  "job_assignments",
  {
    id: uuid().primaryKey().defaultRandom(),
    bookingId: uuid().notNull().references(() => bookings.id, { onDelete: "cascade" }),
    slot: integer().notNull().default(1),
    partnerId: userRef().notNull(),
    active: boolean().notNull().default(true),
    assignedBy: text().notNull(), // auto | admin | offer
    assignedById: uuid(),
    score: integer(),
    startedTripAt: ts(),
    checkedInAt: ts(),
    checkInLat: doublePrecision(),
    checkInLng: doublePrecision(),
    checkInDistanceM: integer(),
    checkInFlagged: boolean().notNull().default(false),
    completedAt: ts(),
    payoutFils: integer().notNull().default(0),
    ...created,
  },
  (t) => [
    index("job_assignments_partner_idx").on(t.partnerId, t.active),
    uniqueIndex("job_assignments_slot_uq").on(t.bookingId, t.slot).where(sql`${t.active}`),
  ],
);

export const jobOffers = pgTable(
  "job_offers",
  {
    id: uuid().primaryKey().defaultRandom(),
    bookingId: uuid().notNull().references(() => bookings.id, { onDelete: "cascade" }),
    slot: integer().notNull().default(1),
    partnerId: userRef().notNull(),
    score: integer(),
    distanceKm: doublePrecision(),
    payoutFils: integer().notNull(),
    status: offerStatus().notNull().default("pending"),
    sentAt: ts().notNull().defaultNow(),
    expiresAt: ts().notNull(),
    respondedAt: ts(),
  },
  (t) => [index("job_offers_partner_idx").on(t.partnerId, t.status), index("job_offers_booking_idx").on(t.bookingId, t.status)],
);

export const checklistItems = pgTable(
  "checklist_items",
  {
    id: uuid().primaryKey().defaultRandom(),
    bookingId: uuid().notNull().references(() => bookings.id, { onDelete: "cascade" }),
    room: text().notNull(),
    task: text().notNull(),
    isAddon: boolean().notNull().default(false),
    sortOrder: integer().notNull().default(0),
    doneAt: ts(),
    doneBy: uuid(),
    skippedReason: text(),
  },
  (t) => [index("checklist_items_booking_idx").on(t.bookingId)],
);

export const jobPhotos = pgTable(
  "job_photos",
  {
    id: uuid().primaryKey().defaultRandom(),
    bookingId: uuid().notNull().references(() => bookings.id, { onDelete: "cascade" }),
    kind: text().notNull(), // before | after | issue | extra_charge | incident
    room: text(),
    fileKey: text().notNull(),
    uploadedBy: uuid().notNull(),
    lat: doublePrecision(),
    lng: doublePrecision(),
    ...created,
  },
  (t) => [index("job_photos_booking_idx").on(t.bookingId)],
);

export const extraCharges = pgTable("extra_charges", {
  id: uuid().primaryKey().defaultRandom(),
  bookingId: uuid().notNull().references(() => bookings.id, { onDelete: "cascade" }),
  addonId: uuid().references(() => addons.id),
  description: text().notNull(),
  unitLabel: text(),
  amountFils: integer().notNull(),
  vatFils: integer().notNull(),
  partnerShareFils: integer().notNull().default(0),
  note: text(),
  photoKey: text(),
  requestedBy: uuid().notNull(),
  status: text().notNull().default("pending"), // pending | approved | declined | paid
  decidedAt: ts(),
  /** Charged to the business account: billed on a monthly invoice, never added to the booking's paidFils. */
  onAccount: boolean().notNull().default(false),
  /** The invoice that billed this on-account charge. Empty until it has been billed. */
  invoiceId: uuid(),
  ...created,
});

export const messages = pgTable(
  "messages",
  {
    id: uuid().primaryKey().defaultRandom(),
    bookingId: uuid().references(() => bookings.id, { onDelete: "cascade" }),
    issueId: uuid(),
    senderId: uuid().notNull(),
    senderRole: text().notNull(), // customer | partner | admin | system
    body: text().notNull(),
    ...created,
  },
  (t) => [index("messages_booking_idx").on(t.bookingId, t.createdAt), index("messages_issue_idx").on(t.issueId, t.createdAt)],
);

export const locationPings = pgTable(
  "location_pings",
  {
    id: uuid().primaryKey().defaultRandom(),
    partnerId: uuid().notNull(),
    bookingId: uuid(),
    lat: doublePrecision().notNull(),
    lng: doublePrecision().notNull(),
    accuracyM: doublePrecision(),
    speed: doublePrecision(),
    heading: doublePrecision(),
    recordedAt: ts().notNull(),
  },
  (t) => [index("location_pings_partner_idx").on(t.partnerId, t.recordedAt), index("location_pings_booking_idx").on(t.bookingId, t.recordedAt)],
);

export const ratings = pgTable("ratings", {
  bookingId: uuid().primaryKey().references(() => bookings.id, { onDelete: "cascade" }),
  customerId: uuid().notNull(),
  partnerId: uuid().notNull(),
  stars: integer().notNull(),
  comment: text(),
  tipFils: integer().notNull().default(0),
  ...created,
});

// ── Money ────────────────────────────────────────────────────────────────────
export const paymentMethods = pgTable("payment_methods", {
  id: uuid().primaryKey().defaultRandom(),
  userId: userRef().notNull(),
  provider: text().notNull(), // stripe | dev
  providerCustomerId: text(),
  providerMethodId: text().notNull(),
  brand: text(),
  last4: text(),
  expMonth: integer(),
  expYear: integer(),
  isDefault: boolean().notNull().default(false),
  ...created,
});

export const payments = pgTable(
  "payments",
  {
    id: uuid().primaryKey().defaultRandom(),
    bookingId: uuid().references(() => bookings.id),
    extraChargeId: uuid().references(() => extraCharges.id),
    invoiceId: uuid(),
    userId: uuid(),
    kind: paymentKind().notNull().default("charge"),
    method: paymentMethod().notNull(),
    provider: text(), // stripe | dev | manual
    providerRef: text(), // Checkout Session / PaymentIntent / Refund id
    checkoutUrl: text(),
    amountFils: integer().notNull(),
    tipFils: integer().notNull().default(0),
    state: paymentState().notNull().default("pending"),
    manualReference: text(),
    proofKey: text(),
    recordedById: uuid(),
    reason: text(),
    issueId: uuid(),
    failureMessage: text(),
    ...timestamps,
  },
  (t) => [index("payments_booking_idx").on(t.bookingId), uniqueIndex("payments_provider_ref_uq").on(t.providerRef).where(sql`${t.providerRef} is not null`)],
);

/** Webhook events already handled (idempotency). */
export const processedEvents = pgTable("processed_events", {
  id: text().primaryKey(),
  provider: text().notNull(),
  ...created,
});

/**
 * Double-entry-style money log. Balances are sums over this table:
 * - customer_wallet (owner = customer): credits +, spends −
 * - partner_earnings (owner = partner): job pay, tips, bonuses +; deductions, payouts −
 * - partner_cash (owner = partner): cash collected on the job (owed to Petals)
 */
export const ledgerEntries = pgTable(
  "ledger_entries",
  {
    id: uuid().primaryKey().defaultRandom(),
    account: text().notNull(), // customer_wallet | partner_earnings | partner_cash
    ownerId: uuid().notNull(),
    amountFils: integer().notNull(), // signed
    kind: text().notNull(), // job_pay | tip | bonus | deduction | payout | wallet_credit | wallet_spend | wallet_refund | referral | cash_collected | cash_settled
    bookingId: uuid(),
    payoutId: uuid(),
    note: text(),
    expiresAt: ts(),
    createdById: uuid(),
    ...created,
  },
  (t) => [index("ledger_owner_idx").on(t.account, t.ownerId, t.createdAt), index("ledger_payout_idx").on(t.payoutId)],
);

export const payouts = pgTable("payouts", {
  id: uuid().primaryKey().defaultRandom(),
  partnerId: userRef().notNull(),
  amountFils: integer().notNull(),
  method: text().notNull().default("bank_transfer"), // bank_transfer | cash
  bankReference: text(),
  proofKey: text(),
  note: text(),
  paidById: uuid().notNull(),
  paidAt: ts().notNull().defaultNow(),
  ...created,
});

export const invoices = pgTable("invoices", {
  id: uuid().primaryKey().defaultRandom(),
  ref: text().notNull().unique(),
  businessId: uuid().references(() => businessAccounts.id),
  customerId: uuid(),
  periodStart: date().notNull(),
  periodEnd: date().notNull(),
  /** [{ label, bookingIds?, extraChargeIds?, amountFils }] */
  lines: jsonb().notNull(),
  subtotalFils: integer().notNull(),
  vatFils: integer().notNull(),
  totalFils: integer().notNull(),
  status: text().notNull().default("issued"), // issued | paid | void
  dueOn: date().notNull(),
  poNumber: text(),
  paidAt: ts(),
  ...timestamps,
});

/**
 * Affiliates: people or businesses (an advertiser, an influencer, a building manager) paid a
 * commission for the customers they send. Each has one code, stored as a promotion pointing here.
 */
export const affiliates = pgTable("affiliates", {
  id: uuid().primaryKey().defaultRandom(),
  name: text().notNull(),
  phone: text(),
  email: text(),
  notes: text(),
  commissionType: text().notNull(), // percent | fixed
  commissionBps: integer(),
  commissionFils: integer(),
  /** Paid on every booking of a customer they sent, not just the first. */
  everyBooking: boolean().notNull().default(false),
  linkVisits: integer().notNull().default(0),
  active: boolean().notNull().default(true),
  ...timestamps,
});

export const promotions = pgTable("promotions", {
  id: uuid().primaryKey().defaultRandom(),
  code: text().notNull().unique(),
  description: text().notNull(),
  type: text().notNull(), // percent | fixed
  percentBps: integer(),
  amountFils: integer(),
  serviceId: uuid().references(() => services.id),
  firstBookingOnly: boolean().notNull().default(false),
  perCustomerLimit: integer().notNull().default(1),
  totalLimit: integer(),
  usedCount: integer().notNull().default(0),
  validFrom: ts(),
  validTo: ts(),
  active: boolean().notNull().default(true),
  /** Set when this is an affiliate's code (managed under Affiliates, may give no discount). */
  affiliateId: uuid().unique().references(() => affiliates.id),
  ...timestamps,
});

export const promotionRedemptions = pgTable(
  "promotion_redemptions",
  {
    promotionId: uuid().notNull().references(() => promotions.id),
    bookingId: uuid().notNull().references(() => bookings.id, { onDelete: "cascade" }),
    customerId: uuid().notNull(),
    discountFils: integer().notNull(),
    ...created,
  },
  (t) => [primaryKey({ columns: [t.promotionId, t.bookingId] })],
);

/** Earned when a booking closes. Reduced if the booking is refunded later. */
export const affiliateCommissions = pgTable(
  "affiliate_commissions",
  {
    id: uuid().primaryKey().defaultRandom(),
    affiliateId: uuid().notNull().references(() => affiliates.id),
    bookingId: uuid().notNull().unique().references(() => bookings.id, { onDelete: "cascade" }),
    customerId: uuid().notNull(),
    /** The pre-tax amount the commission was worked out on. */
    baseFils: integer().notNull(),
    amountFils: integer().notNull(),
    ...created,
  },
  (t) => [index("affiliate_commissions_affiliate_idx").on(t.affiliateId, t.customerId)],
);

/** Money the owner says they paid an affiliate. The app only records it; it moves no money. */
export const affiliatePayouts = pgTable("affiliate_payouts", {
  id: uuid().primaryKey().defaultRandom(),
  affiliateId: uuid().notNull().references(() => affiliates.id),
  amountFils: integer().notNull(),
  method: text().notNull(), // zelle | bank_transfer | cash | other
  reference: text(),
  recordedById: uuid().notNull(),
  ...created,
});

export const referrals = pgTable("referrals", {
  id: uuid().primaryKey().defaultRandom(),
  referrerId: userRef().notNull(),
  refereeId: userRef().notNull().unique(),
  status: text().notNull().default("pending"), // pending | rewarded | blocked
  rewardedAt: ts(),
  ...created,
});

// ── Support ──────────────────────────────────────────────────────────────────
export const issues = pgTable(
  "issues",
  {
    id: uuid().primaryKey().defaultRandom(),
    ref: text().notNull().unique(), // ISS-3072
    bookingId: uuid().references(() => bookings.id),
    customerId: uuid(),
    partnerId: uuid(),
    raisedByRole: text().notNull(), // customer | partner | admin
    type: text().notNull(), // missed_area | damage | late | behaviour | billing | other | incident | payout
    description: text().notNull(),
    status: issueStatus().notNull().default("open"),
    priority: text().notNull().default("normal"), // normal | urgent
    isDispute: boolean().notNull().default(false),
    assignedTo: uuid(),
    /** [{ id, kind: reclean|refund|credit, amountFils, label }] offered to the customer. */
    offeredResolutions: jsonb().$type<{ id: string; kind: string; amountFils: number; label: string }[]>(),
    chosenResolution: text(),
    partnerOutcome: text(), // deduct | none
    partnerDeductionFils: integer(),
    resolvedAt: ts(),
    resolvedBy: uuid(),
    ...timestamps,
  },
  (t) => [index("issues_status_idx").on(t.status, t.createdAt)],
);

export const issuePhotos = pgTable("issue_photos", {
  id: uuid().primaryKey().defaultRandom(),
  issueId: uuid().notNull().references(() => issues.id, { onDelete: "cascade" }),
  fileKey: text().notNull(),
  uploadedBy: uuid().notNull(),
  ...created,
});

export const sosEvents = pgTable("sos_events", {
  id: uuid().primaryKey().defaultRandom(),
  partnerId: uuid().notNull(),
  bookingId: uuid(),
  lat: doublePrecision(),
  lng: doublePrecision(),
  status: text().notNull().default("active"), // active | cancelled | resolved
  resolvedBy: uuid(),
  resolvedAt: ts(),
  note: text(),
  ...created,
});

// ── Notifications ────────────────────────────────────────────────────────────
export const notifications = pgTable(
  "notifications",
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid().notNull(),
    kind: text().notNull(),
    title: text().notNull(),
    body: text().notNull(),
    data: jsonb(),
    readAt: ts(),
    ...created,
  },
  (t) => [index("notifications_user_idx").on(t.userId, t.createdAt)],
);

export const pushTokens = pgTable("push_tokens", {
  token: text().primaryKey(),
  userId: uuid().notNull(),
  platform: text(),
  ...timestamps,
});

export const broadcasts = pgTable("broadcasts", {
  id: uuid().primaryKey().defaultRandom(),
  channel: text().notNull(), // push | sms
  /** { role: customer|partner, zoneIds?: string[], inactiveDays?: number } */
  audience: jsonb().notNull(),
  messageEn: text().notNull(),
  messageEs: text().notNull(),
  scheduledAt: ts().notNull(),
  sentAt: ts(),
  recipientCount: integer(),
  createdBy: uuid().notNull(),
  ...created,
});

// ── Files ────────────────────────────────────────────────────────────────────
export const uploads = pgTable("uploads", {
  key: text().primaryKey(),
  ownerId: uuid().notNull(),
  contentType: text().notNull(),
  sizeBytes: integer().notNull(),
  purpose: text().notNull(), // job_photo | document | issue | avatar | proof
  ...created,
});

// ── Background jobs (Postgres-backed queue) ──────────────────────────────────
export const jobs = pgTable(
  "jobs",
  {
    id: uuid().primaryKey().defaultRandom(),
    type: text().notNull(),
    payload: jsonb().notNull().default({}),
    /** Deduplicates scheduled work, e.g. "offer-expire:<offerId>". */
    dedupeKey: text(),
    runAt: ts().notNull().defaultNow(),
    attempts: integer().notNull().default(0),
    maxAttempts: integer().notNull().default(5),
    lockedAt: ts(),
    lockedBy: text(),
    lastError: text(),
    doneAt: ts(),
    ...created,
  },
  (t) => [
    index("jobs_due_idx").on(t.runAt).where(sql`${t.doneAt} is null`),
    uniqueIndex("jobs_dedupe_uq").on(t.dedupeKey).where(sql`${t.dedupeKey} is not null and ${t.doneAt} is null`),
  ],
);

export type Booking = typeof bookings.$inferSelect;
export type Service = typeof services.$inferSelect;
export type Addon = typeof addons.$inferSelect;
export type Zone = typeof zones.$inferSelect;
export type PartnerProfile = typeof partnerProfiles.$inferSelect;
export type Issue = typeof issues.$inferSelect;

// ── Consultation requests from the public website ───────────────────────────
export const consultationRequests = pgTable(
  "consultation_requests",
  {
    id: uuid().primaryKey().defaultRandom(),
    name: text().notNull(),
    phone: text().notNull(),
    email: text(),
    /** Free text: the service the visitor is interested in. */
    service: text(),
    bestTime: text(),
    message: text(),
    status: text().notNull().default("new"),
    handledNote: text(),
    ...timestamps,
  },
  (t) => [index("consultation_requests_status_idx").on(t.status, t.createdAt)],
);
export type ConsultationRequest = typeof consultationRequests.$inferSelect;
