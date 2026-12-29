/**
 * Response shapes of the admin API (`/v1/admin/...`), read from the server
 * services (apps/server/src/modules/**). Dates arrive as ISO strings.
 * Money is always integer fils.
 */
import type { AdminRole, JobStatus } from "@petals/shared";

export type Iso = string;
export type PaymentMethod = "card" | "cash" | "bank_transfer" | "invoice" | "wallet";
export type PaymentStatus = "unpaid" | "paid" | "partially_refunded" | "refunded";
export type PaymentState = "pending" | "succeeded" | "failed" | "cancelled";

// ── Catalog ──────────────────────────────────────────────────────────────────
export interface Zone {
  id: string;
  slug: string;
  nameEn: string;
  nameEs: string;
  lat: number;
  lng: number;
  radiusKm: number;
  active: boolean;
}

export interface Addon {
  id: string;
  serviceId: string;
  nameEn: string;
  nameEs: string;
  priceFils: number;
  extraMinutes: number;
  partnerShareFils: number;
  onSiteOnly: boolean;
  active: boolean;
  sortOrder: number;
}

export interface Service {
  id: string;
  slug: string;
  category: "home" | "business";
  nameEn: string;
  nameEs: string;
  descriptionEn: string;
  descriptionEs: string;
  pricingModel: "hourly" | "per_unit";
  rateFils: number;
  unitLabelEn: string | null;
  unitLabelEs: string | null;
  minutesPerUnit: number | null;
  suppliesPerHourFils: number;
  minHours: number;
  maxHours: number;
  maxCleaners: number;
  partnerPayFils: number;
  partnerShareBps: number;
  checklist: { room: string; tasks: string[]; off?: string[] }[];
  active: boolean;
  sortOrder: number;
  addons: Addon[];
}

export interface TimeRule {
  id: string;
  serviceId: string | null;
  name: string;
  /** 0 = Sunday … 6 = Saturday. Empty = every day. */
  days: number[];
  startTime: string;
  endTime: string;
  pctBps: number;
  seasonFrom: string | null;
  seasonTo: string | null;
  active: boolean;
}

export interface AdminCatalog {
  services: Service[];
  timeRules: TimeRule[];
  zones: Zone[];
}

export interface PriceLine {
  label: string;
  amountFils: number;
  kind: "item" | "discount" | "surcharge";
}

/** POST /v1/admin/quote (quoteToJson). */
export interface Quote {
  serviceId: string;
  cleaners: number;
  durationMin: number;
  units: number | null;
  bringSupplies: boolean;
  addons: { id: string; nameEn: string; nameEs: string; priceFils: number }[];
  lines: PriceLine[];
  subtotalFils: number;
  vatFils: number;
  totalFils: number;
  promotionId: string | null;
}

// ── Dashboards ───────────────────────────────────────────────────────────────
export interface LiveRow {
  id: string;
  ref: string;
  status: JobStatus;
  serviceEn: string;
  customer: string | null;
  area: string;
  zoneId: string | null;
  startAt: Iso;
  endAt: Iso;
  durationMin: number;
  cleaners: number;
  totalFils: number;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  lateMinutes: number | null;
  lat: number;
  lng: number;
  businessId: string | null;
  partners: { id: string; name: string; startedTripAt: Iso | null; checkedInAt: Iso | null }[];
}

export type AlertType = "sos" | "unassigned" | "late" | "over_time" | "approval";

export interface Alert {
  type: AlertType | string;
  bookingId?: string;
  ref?: string;
  message: string;
  at?: Iso;
  severity: "high" | "medium" | "low";
  meta?: { sosId?: string; lat?: number | null; lng?: number | null; bookingId?: string | null; minutes?: number };
}

export interface Overview {
  date: string;
  bookingsToday: number;
  bookingsLastWeek: number;
  liveJobs: number;
  inProgress: number;
  onTheWay: number;
  revenueTodayFils: number;
  revenueLastWeekFils: number;
  completionRatePct: number;
  lateArrivals: number;
  lateOver15: number;
  openDisputes: number;
  partnerApplications: number;
  /** "08" → count */
  byHourToday: Record<string, number>;
  byHourLastWeek: Record<string, number>;
  todayWork: { done: number; running: number; notStarted: number };
  /** Monday to Sunday of this week. */
  weekRevenue: { date: string; revenueFils: number }[];
  /** This week's booked value per service, biggest first. */
  serviceTotals: { serviceEn: string; totalFils: number }[];
  toApprove: number;
  toAssign: number;
  liveTable: LiveRow[];
  needsAttention: Alert[];
  support: { open: number; disputes: number };
}

export type LiveColumn = "unassigned" | "partner_assigned" | "on_the_way" | "arrived" | "in_progress" | "completed";

export type PresenceState = "available" | "travelling" | "on_site" | "away" | "no_signal";

/** A cleaner who is online or on a job. */
export interface Cleaner {
  id: string;
  name: string;
  phone: string | null;
  online: boolean;
  lat: number | null;
  lng: number | null;
  lastSeenAt: Iso | null;
  zoneIds: string[];
  skills: string[];
  busy: boolean;
  state: PresenceState;
  /** Metres from the current job's address. */
  distanceM: number | null;
  job: { id: string; ref: string; status: string; checkedIn: boolean; lat: number; lng: number } | null;
}

export interface LiveBoard {
  at: Iso;
  columns: Record<LiveColumn, LiveRow[]>;
  partners: Cleaner[];
  zones: { id: string; nameEn: string; lat: number; lng: number; online: number }[];
  alerts: Alert[];
}

export interface Reports {
  months: string[];
  revenueByMonth: { month: string; revenueFils: number; bookings: number }[];
  serviceMix: { service: string; pct: number; count: number }[];
  cancellationReasons: { reason: string; pct: number; count: number }[];
  repeatRate: { cohort: string; customers: number; m1: number | null; m2: number | null; m3: number | null }[];
  partnerPerformance: { id: string; name: string; jobs: number; rating: number; onTimePct: number; score: number }[];
}

// ── Bookings ─────────────────────────────────────────────────────────────────
export interface BookingListRow {
  id: string;
  ref: string;
  status: JobStatus;
  startAt: Iso;
  durationMin: number;
  units: number | null;
  customer: string | null;
  phone: string | null;
  businessId: string | null;
  serviceEn: string;
  area: string;
  partners: string[];
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  totalFils: number;
}

export interface BookingList {
  total: number;
  page: number;
  pageSize: number;
  rows: BookingListRow[];
}

export interface BookingPartner {
  id: string;
  name: string | null;
  rating: number | null;
  jobsDone: number;
  slot: number;
  startedTripAt: Iso | null;
  checkedInAt: Iso | null;
  checkInDistanceM: number | null;
  checkInFlagged: boolean;
  completedAt: Iso | null;
  phone?: string | null;
  payoutFils?: number;
  assignedBy?: string;
  score?: number | null;
  location?: { lat: number; lng: number | null };
}

export interface CancelQuote {
  allowed: boolean;
  rule: "unpaid" | "free" | "within_window" | "on_the_way" | "partner_late" | "not_allowed";
  feeFils: number;
  refundFils: number;
  hoursBefore: number;
}

export interface BookingEvent {
  type: string;
  from: JobStatus | null;
  to: JobStatus | null;
  message: string | null;
  at: Iso;
  actorRole?: string | null;
  actorId?: string | null;
  meta?: unknown;
}

export interface BookingPayment {
  id: string;
  kind: "charge" | "refund";
  method: PaymentMethod;
  amountFils: number;
  state: PaymentState;
  reference: string | null;
  reason: string | null;
  createdAt: Iso;
  checkoutUrl: string | null;
}

/** GET /v1/admin/bookings/:id (bookingDetail with viewer role "admin"). */
export interface BookingDetail {
  id: string;
  ref: string;
  status: JobStatus;
  service: { id: string; slug: string; nameEn: string; nameEs: string; pricingModel: "hourly" | "per_unit" } | null;
  startAt: Iso;
  endAt: Iso;
  durationMin: number;
  cleaners: number;
  units: number | null;
  propertyType: string | null;
  bedrooms: number | null;
  bringSupplies: boolean;
  notes: string | null;
  address: { label?: string; line1?: string; area?: string; city?: string; accessNotes?: string | null; lat: number; lng: number };
  addons: { id: string; nameEn: string; nameEs: string; priceFils: number }[];
  partners: BookingPartner[];
  checklist: { id: string; room: string; task: string; isAddon: boolean; done: boolean; skippedReason: string | null }[];
  photos: { id: string; kind: string; room: string | null; url: string; createdAt: Iso }[];
  extraCharges: { id: string; description: string; amountFils: number; vatFils: number; note: string | null; status: string; onAccount: boolean; photoUrl: string | null; createdAt: Iso }[];
  timeline: BookingEvent[];
  lateMinutes: number | null;
  completedAt: Iso | null;
  closedAt: Iso | null;
  subscriptionId: string | null;
  businessId: string | null;
  siteId: string | null;
  price: Quote & { manualDiscountReason?: string | null };
  subtotalFils: number;
  vatFils: number;
  totalFils: number;
  paidFils: number;
  refundedFils: number;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  holdExpiresAt: Iso | null;
  pendingCheckoutUrl: string | null;
  rating: { stars: number; comment: string | null; tipFils: number } | null;
  issues: { id: string; ref: string; status: string; type: string }[];
  cancelQuote: CancelQuote;
  cancelReason: string | null;
  cancelFeeFils: number;
  customer: { id: string; name: string | null; phone: string | null; email: string | null } | null;
  payments: BookingPayment[];
  partnerPayFils: number;
  assignmentsHistory: { partnerId: string; active: boolean; assignedBy: string; createdAt: Iso }[];
  createdByRole: string;
  zoneId: string | null;
  preferredPartnerId: string | null;
}

/** GET /v1/admin/bookings/:id/candidates */
export interface Candidate {
  partnerId: string;
  name: string | null;
  tier: string;
  jobsDone: number;
  rating: number | null;
  distanceKm: number | null;
  etaMin: number | null;
  score: number;
  skills: string[];
  online: boolean;
  favourite: boolean;
  jobsThatDay: number;
  declined: boolean;
}

// ── Customers ────────────────────────────────────────────────────────────────
export interface Address {
  id: string;
  userId: string | null;
  businessId: string | null;
  label: string;
  line1: string;
  area: string;
  city: string;
  zoneId: string | null;
  lat: number;
  lng: number;
  propertyType: string | null;
  bedrooms: number | null;
  accessNotes: string | null;
  isDefault: boolean;
}

export interface CustomerListRow {
  id: string;
  name: string | null;
  phone: string | null;
  email: string | null;
  status: string;
  area: string | null;
  bookings: number;
  lifetimeSpendFils: number;
  plan: string | null;
  lastBookingAt: Iso | null;
  createdAt: Iso;
}

export interface LedgerEntry {
  id: string;
  account: string;
  ownerId: string;
  amountFils: number;
  kind: string;
  bookingId: string | null;
  payoutId: string | null;
  note: string | null;
  expiresAt: Iso | null;
  createdAt: Iso;
}

export interface Subscription {
  id: string;
  customerId: string;
  serviceId: string;
  addressId: string;
  frequency: "weekly" | "biweekly" | "monthly";
  dayOfWeek: number;
  startTime: string;
  durationMin: number;
  cleaners: number;
  bringSupplies: boolean;
  addonIds: string[];
  preferredPartnerId: string | null;
  notes: string | null;
  status: "active" | "paused" | "cancelled";
  pausedUntil: string | null;
  createdAt: Iso;
}

export interface CustomerDetail {
  id: string;
  name: string | null;
  phone: string | null;
  email: string | null;
  locale: string;
  status: string;
  createdAt: Iso;
  referralCode: string | null;
  bookings: number;
  addresses: Address[];
  walletFils: number;
  walletEntries: LedgerEntry[];
  avgRatingGiven: number | null;
  openIssues: number;
  referrals: number;
  subscriptions: Subscription[];
  businesses: { id: string; name: string; role: string; siteIds: string[] }[];
  recentPayments: { id: string; ref: string | null; kind: "charge" | "refund"; method: PaymentMethod; amountFils: number; state: PaymentState; createdAt: Iso }[];
  notes: { id: string; body: string; author: string | null; createdAt: Iso }[];
}

/** GET /v1/admin/customers/lookup?phone= (null when unknown) */
export interface CustomerLookup {
  id: string;
  name: string | null;
  phone: string | null;
  locale: string;
  pastBookings: number;
  addresses: Address[];
}

// ── Business accounts ────────────────────────────────────────────────────────
export interface BusinessListRow {
  id: string;
  name: string;
  sites: number;
  activeContracts: number;
  monthlyValueFils: number;
  unpaidFils: number;
  oldestDue: string | null;
  renewal: string | null;
}

export interface Contract {
  id: string;
  ref: string;
  businessId: string;
  siteId: string;
  serviceId: string;
  description: string;
  schedule: { days: number[]; startTime: string; durationMin: number; cleaners: number; bringSupplies: boolean };
  visitPriceFils: number;
  startsOn: string;
  endsOn: string;
  status: "active" | "paused" | "ended";
  generatedUntil: string | null;
  serviceEn: string;
  serviceEs: string;
}

export interface Invoice {
  id: string;
  ref: string;
  businessId: string | null;
  customerId: string | null;
  periodStart: string;
  periodEnd: string;
  lines: { label: string; bookingIds?: string[]; extraChargeIds?: string[]; amountFils: number }[];
  subtotalFils: number;
  vatFils: number;
  totalFils: number;
  status: "issued" | "paid" | "void";
  dueOn: string;
  poNumber: string | null;
  paidAt: Iso | null;
  createdAt: Iso;
}

export interface BusinessDetail {
  id: string;
  name: string;
  trn: string | null;
  billingEmail: string | null;
  creditLimitFils: number;
  paymentTermsDays: number;
  stats: { monthSpendFils: number; visits: number; onTimePct: number };
  sites: {
    id: string;
    name: string;
    areaM2: number | null;
    contactName: string | null;
    contactPhone: string | null;
    address: { id: string; line1: string; area: string; lat: number; lng: number; accessNotes: string | null };
    nextVisit: { bookingId: string; ref: string; startAt: Iso; status: JobStatus } | null;
  }[];
  contracts: Contract[];
  members: { userId: string; role: string; siteIds: string[]; name: string | null; phone: string | null }[];
  invites: { phone: string; role: string; createdAt: Iso }[];
  invoices: Invoice[];
  upcoming: { id: string; ref: string; siteId: string | null; startAt: Iso; status: JobStatus; totalFils: number }[];
}

// ── Partners ─────────────────────────────────────────────────────────────────
export type ApplicationStatus = "draft" | "submitted" | "changes_requested" | "approved" | "rejected";

export interface PartnerListRow {
  id: string;
  code: string;
  name: string | null;
  phone: string | null;
  status: "active" | "pending" | "suspended";
  applicationStatus: ApplicationStatus;
  tier: string;
  skills: string[];
  zoneIds: string[];
  online: boolean;
  rating: number | null;
  jobsDone: number;
  appliedAt: Iso;
  quizScore: number | null;
  expiringDocuments: { type: string; expiresOn: string | null }[];
}

export interface PartnerDocument {
  id: string;
  type: string;
  status: "pending" | "approved" | "rejected";
  rejectReason: string | null;
  expiresOn: string | null;
  daysLeft: number | null;
  url: string;
}

export interface PartnerDetail {
  userId: string;
  code: string;
  name: string | null;
  phone: string | null;
  status: "active" | "pending" | "suspended";
  applicationStatus: ApplicationStatus;
  reviewNote: string | null;
  profile: {
    fullName: string | null;
    dateOfBirth: string | null;
    nationality: string | null;
    languages: string[];
    homeArea: string | null;
    homeLat: number | null;
    homeLng: number | null;
    skills: string[];
    zoneIds: string[];
    hasTransport: boolean;
    emergencyContact: string | null;
  };
  tier: string;
  online: boolean;
  availability: { days?: number[]; from?: string; to?: string; maxJobsPerDay?: number; maxKm?: number; breakMin?: number; autoAccept?: boolean };
  documents: PartnerDocument[];
  bank: { holderName: string; last4: string; bankName: string | null } | null;
  quizScore: number | null;
  steps: Record<string, boolean>;
  readyToSubmit: boolean;
  stats: { rating: number | null; ratingCount: number; jobsDone: number; onTimePct: number; acceptancePct: number; strikes90d: number; score: number; tier: string } | null;
  strikes: { id: string; partnerId: string; bookingId: string | null; reason: string; createdBy: string | null; createdAt: Iso }[];
  notes: { id: string; body: string; authorId: string; createdAt: Iso }[];
  earnedThisMonthFils: number;
  balanceFils: number;
  cashHeldFils: number;
  recentJobs: { bookingId: string; ref: string; startAt: Iso; status: JobStatus; durationMin: number; area: string | undefined; payoutFils: number; active: boolean; stars: number | null }[];
}

/** GET /v1/admin/partners/:id/bank (audited). */
export interface BankDetails {
  holderName: string;
  routingNumber: string;
  accountNumber: string;
  bankName: string | null;
}

// ── Finance ──────────────────────────────────────────────────────────────────
export interface FinanceSummary {
  month: string;
  bookings: number;
  grossFils: number;
  vatFils: number;
  netCommissionFils: number;
  refundsFils: number;
  payoutsDueFils: number;
}

export interface PartnerBalance {
  partnerId: string;
  name: string | null;
  code: string | null;
  jobs: number;
  jobPayFils: number;
  tipsFils: number;
  bonusFils: number;
  deductionsFils: number;
  paidOutFils: number;
  cashHeldFils: number;
  payableFils: number;
  bank: { holderName: string; last4: string; bankName: string | null } | null;
  onHold: string | null;
  heldForDisputes: { ref: string; amountFils: number }[];
}

export interface PayoutRow {
  p: { id: string; partnerId: string; amountFils: number; method: "bank_transfer" | "cash"; bankReference: string | null; proofKey: string | null; note: string | null; paidById: string; paidAt: Iso };
  name: string | null;
}

export interface TransactionRow {
  p: {
    id: string;
    bookingId: string | null;
    kind: "charge" | "refund";
    method: PaymentMethod;
    provider: string | null;
    providerRef: string | null;
    amountFils: number;
    tipFils: number;
    state: PaymentState;
    manualReference: string | null;
    reason: string | null;
    createdAt: Iso;
  };
  ref: string | null;
  customer: string | null;
}

// ── Support ──────────────────────────────────────────────────────────────────
export type IssueStatus = "open" | "waiting_customer" | "resolved" | "escalated";

export interface IssueListRow {
  id: string;
  ref: string;
  type: string;
  status: IssueStatus;
  isDispute: boolean;
  priority: "normal" | "urgent";
  description: string;
  customerName: string | null;
  bookingRef: string | null;
  raisedByRole: string;
  createdAt: Iso;
}

export interface ResolutionOption {
  id: string;
  kind: "reclean" | "refund" | "credit";
  amountFils: number;
  label: string;
}

export interface IssueDetail {
  id: string;
  ref: string;
  type: string;
  status: IssueStatus;
  isDispute: boolean;
  priority: "normal" | "urgent";
  description: string;
  createdAt: Iso;
  resolvedAt: Iso | null;
  offeredResolutions: ResolutionOption[] | null;
  chosenResolution: string | null;
  photos: { id: string; url: string }[];
  messages: { id: string; body: string; senderRole: string; senderName: string | null; createdAt: Iso }[];
  bookingId: string | null;
  assignedTo: string | null;
  partnerOutcome: "deduct" | "none" | null;
  partnerDeductionFils: number | null;
  customer: { id: string; name: string | null; phone: string | null } | null;
  partner: { id: string; name: string | null } | null;
  booking: BookingDetail | null;
  gps: { lat: number; lng: number; at: Iso }[];
}

// ── Promotions ───────────────────────────────────────────────────────────────
export type AffiliatePayoutMethod = "zelle" | "bank_transfer" | "cash" | "other";

export interface Affiliate {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  notes: string | null;
  code: string;
  link: string;
  discountType: "percent" | "fixed";
  discountBps: number | null;
  discountFils: number | null;
  newCustomersOnly: boolean;
  commissionType: "percent" | "fixed";
  commissionBps: number | null;
  commissionFils: number | null;
  everyBooking: boolean;
  linkVisits: number;
  active: boolean;
  bookings: number;
  completed: number;
  earnedFils: number;
  paidFils: number;
  owedFils: number;
}

export interface AffiliateDetail extends Affiliate {
  commissions: { id: string; bookingId: string; ref: string; customer: string | null; baseFils: number; amountFils: number; createdAt: string }[];
  upcoming: { bookingId: string; ref: string; customer: string | null; status: string; startAt: string; subtotalFils: number }[];
  payouts: { id: string; amountFils: number; method: AffiliatePayoutMethod; reference: string | null; createdAt: string }[];
}

export interface Promotion {
  id: string;
  code: string;
  description: string;
  type: "percent" | "fixed";
  percentBps: number | null;
  amountFils: number | null;
  serviceId: string | null;
  firstBookingOnly: boolean;
  perCustomerLimit: number;
  totalLimit: number | null;
  usedCount: number;
  validFrom: Iso | null;
  validTo: Iso | null;
  active: boolean;
  createdAt: Iso;
}

export interface Broadcast {
  id: string;
  channel: "push" | "sms";
  audience: { role: "customer" | "partner"; zoneIds?: string[]; inactiveDays?: number; title?: string };
  messageEn: string;
  messageEs: string;
  scheduledAt: Iso;
  sentAt: Iso | null;
  recipientCount: number | null;
  createdBy: string;
  createdAt: Iso;
}

// ── Settings, staff, audit ───────────────────────────────────────────────────
export interface SettingsMap {
  cancellation: { freeHoursBefore: number; lateFeeFils: number; onTheWayPercentBps: number; partnerLateMinutes: number; partnerLateCreditFils: number };
  dispatch: {
    autoAssign: boolean;
    offerTimeoutSeconds: number;
    maxKm: number;
    assignHoursBefore: number;
    maxOffers: number;
    weights: { distance: number; rating: number; availability: number; favourite: number };
  };
  sizePricing: { includedBathrooms: number; extraBathroomFils: number; includedSqft: number; stepSqft: number; stepFils: number };
  plans: { weeklyBps: number; biweeklyBps: number; monthlyBps: number };
  slots: { firstStart: string; lastStart: string; stepMinutes: number };
  booking: { unpaidHoldMinutes: number; autoCloseHours: number; checkInRadiusM: number; minLeadHours: number };
  referral: { friendDiscountFils: number; referrerCreditFils: number; bonusAfter: number };
  partnerPay: { lateDeductionFils: number; lateGraceMinutes: number };
  company: { name: string; trn: string; address: string; supportPhone: string };
  trust: { googleRating: number; googleReviewCount: number; googleReviewsUrl: string; testimonials: { name: string; area: string; text: string }[] };
}

export type SettingsKey = keyof SettingsMap;

export interface StaffMember {
  id: string;
  name: string | null;
  email: string | null;
  status: "active" | "pending" | "suspended";
  adminRole: AdminRole;
  twoFactor: boolean;
  twoFactorOff: boolean;
  lastLoginAt: Iso | null;
  createdAt: Iso;
}

export interface AuditRow {
  a: { id: string; actorId: string | null; actorRole: string | null; action: string; entity: string | null; entityId: string | null; meta: unknown; ip: string | null; at: Iso };
  actor: string | null;
}
