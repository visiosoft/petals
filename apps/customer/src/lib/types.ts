/** Response shapes of the customer endpoints (read from apps/server/src/modules/*). Amounts are integer cents (fields are named *Fils). */
import type { JobStatus } from "@petals/shared";

export type { JobStatus };

export interface Addon {
  id: string;
  serviceId: string;
  nameEn: string;
  nameEs: string;
  priceFils: number;
  extraMinutes: number;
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
  checklist: { room: string; tasks: string[] }[];
  addons: Addon[];
}

export interface CancellationPolicy {
  freeHoursBefore: number;
  lateFeeFils: number;
  onTheWayPercentBps: number;
  partnerLateMinutes: number;
  partnerLateCreditFils: number;
}

export interface Catalog {
  services: Service[];
  timeRules: { id: string; serviceId: string | null; name: string; days: number[]; startTime: string; endTime: string; pctBps: number }[];
  zones: { id: string; nameEn: string; nameEs: string }[];
  sizePricing: { includedBathrooms: number; extraBathroomFils: number; includedSqft: number; stepSqft: number; stepFils: number };
  plans: { weeklyBps: number; biweeklyBps: number; monthlyBps: number };
  slots: { firstStart: string; lastStart: string; stepMinutes: number };
  cancellation: CancellationPolicy;
  assignHoursBefore: number;
  trust?: {
    google: { rating: number; count: number; url: string | null } | null;
    customers: { rating: number; count: number } | null;
    testimonials: { name: string; area: string; text: string }[];
  };
}

export interface Slot {
  time: string;
  startAt: string;
  free: number;
  available: boolean;
  /** Already past, or inside the minimum notice. */
  tooSoon: boolean;
  hint: string | null;
}

export interface Availability {
  days: string[];
  /** With freeDays=1: the most cleaners free at any time of each day. */
  dayFree?: Record<string, number>;
  date: string;
  slots: Slot[];
}

export interface QuoteLine {
  label: string;
  amountFils: number;
  kind: "item" | "discount" | "surcharge";
}

export interface Quote {
  serviceId: string;
  cleaners: number;
  durationMin: number;
  units: number | null;
  bringSupplies: boolean;
  addons: { id: string; nameEn: string; nameEs: string; priceFils: number }[];
  lines: QuoteLine[];
  subtotalFils: number;
  vatFils: number;
  totalFils: number;
  promotionId: string | null;
}

export type PropertyType = "apartment" | "villa" | "office" | "warehouse" | "other";

export interface Address {
  id: string;
  label: string;
  line1: string;
  area: string;
  city: string;
  zoneId: string | null;
  lat: number;
  lng: number;
  propertyType: PropertyType | null;
  bedrooms: number | null;
  accessNotes: string | null;
  isDefault: boolean;
  inServiceArea?: boolean;
}

export interface BookingPartner {
  id: string;
  name: string;
  rating: number | null;
  jobsDone: number;
  slot: number;
  startedTripAt: string | null;
  checkedInAt: string | null;
  completedAt: string | null;
  location?: { lat: number; lng: number };
}

export interface CancelQuote {
  allowed: boolean;
  rule: "unpaid" | "free" | "within_window" | "on_the_way" | "partner_late" | "not_allowed";
  feeFils: number;
  refundFils: number;
  hoursBefore: number;
}

export interface ExtraCharge {
  id: string;
  /** Billed to the business account on a monthly invoice, so not part of `paidFils`. */
  onAccount: boolean;
  description: string;
  amountFils: number;
  vatFils: number;
  note: string | null;
  status: "pending" | "approved" | "declined" | "paid";
  photoUrl: string | null;
  createdAt: string;
}

export interface BookingDetail {
  id: string;
  ref: string;
  status: JobStatus;
  service: { id: string; slug: string; nameEn: string; nameEs: string; pricingModel: "hourly" | "per_unit" } | null;
  startAt: string;
  endAt: string;
  durationMin: number;
  cleaners: number;
  units: number | null;
  propertyType: string | null;
  bedrooms: number | null;
  bathrooms?: number | null;
  sqft?: number | null;
  extraServices?: { serviceId: string; nameEn: string; nameEs: string }[];
  bringSupplies: boolean;
  notes: string | null;
  address: { label?: string; line1?: string; area?: string; city?: string; accessNotes?: string | null; lat: number; lng: number };
  addons: { id: string; nameEn: string; nameEs: string; priceFils: number }[];
  partners: BookingPartner[];
  checklist: { id: string; room: string; task: string; isAddon: boolean; done: boolean; skippedReason: string | null }[];
  photos: { id: string; kind: "before" | "after" | "evidence"; room: string | null; url: string; createdAt: string }[];
  extraCharges: ExtraCharge[];
  timeline: { type: string; from: JobStatus | null; to: JobStatus | null; message: string | null; at: string }[];
  lateMinutes: number | null;
  completedAt: string | null;
  closedAt: string | null;
  subscriptionId: string | null;
  businessId: string | null;
  siteId: string | null;
  price: { lines?: QuoteLine[] } | null;
  subtotalFils: number;
  vatFils: number;
  totalFils: number;
  paidFils: number;
  refundedFils: number;
  paymentMethod: "card" | "cash" | "bank_transfer" | "invoice" | "wallet";
  paymentStatus: "unpaid" | "paid" | "partially_refunded" | "refunded";
  holdExpiresAt: string | null;
  pendingCheckoutUrl: string | null;
  lastPaymentState: "pending" | "succeeded" | "failed" | "cancelled" | null;
  rating: { stars: number; comment: string | null; tipFils: number | null } | null;
  issues: { id: string; ref: string; status: IssueStatus; type: string }[];
  cancelQuote: CancelQuote;
  cancelReason: string | null;
  cancelFeeFils: number | null;
}

export interface BookingRow {
  id: string;
  ref: string;
  status: JobStatus;
  serviceEn: string;
  serviceEs: string;
  startAt: string;
  durationMin: number;
  units: number | null;
  address: { label?: string; line1?: string; area?: string } | null;
  totalFils: number;
  paymentStatus: BookingDetail["paymentStatus"];
  subscriptionId: string | null;
  partners: string[];
}

export interface CreateBookingResult {
  booking: BookingDetail;
  checkoutUrl: string | null;
  subscriptionId?: string;
}

export interface Message {
  id: string;
  bookingId: string | null;
  issueId: string | null;
  senderId: string;
  senderRole: "customer" | "partner" | "admin" | "system";
  body: string;
  createdAt: string;
}

export type IssueStatus = "open" | "waiting_customer" | "resolved" | "escalated";
export type IssueType = "missed_area" | "damage" | "late" | "behaviour" | "billing" | "other";

export interface IssueRow {
  id: string;
  ref: string;
  type: string;
  status: IssueStatus;
  isDispute: boolean;
  description: string;
  bookingRef: string | null;
  createdAt: string;
}

export interface IssueDetail {
  id: string;
  ref: string;
  type: string;
  status: IssueStatus;
  isDispute: boolean;
  description: string;
  createdAt: string;
  resolvedAt: string | null;
  offeredResolutions: { id: string; kind: "reclean" | "refund" | "credit"; amountFils: number; label: string }[] | null;
  chosenResolution: string | null;
  photos: { id: string; url: string }[];
  messages: { id: string; body: string; senderRole: string; senderName: string | null; createdAt: string }[];
  bookingId: string | null;
}

export interface Subscription {
  id: string;
  serviceId: string;
  addressId: string;
  frequency: "weekly" | "biweekly" | "monthly";
  dayOfWeek: number;
  startTime: string;
  durationMin: number;
  cleaners: number;
  bringSupplies: boolean;
  status: "active" | "paused" | "cancelled";
  pausedUntil: string | null;
  preferredPartnerId: string | null;
  serviceEn: string;
  serviceEs: string;
  pricePerVisitFils: number | null;
  savingPerVisitFils: number | null;
  upcoming: { bookingId: string; ref: string; startAt: string; status: JobStatus; paymentStatus: string }[];
}

export interface WalletEntry {
  id: string;
  amountFils: number;
  kind: string;
  bookingId: string | null;
  note: string | null;
  expiresAt: string | null;
  createdAt: string;
}

export interface Favourite {
  partnerId: string;
  name: string;
  rating: number | null;
  jobsWithYou: number;
  skills: string[];
}

export interface Referral {
  code: string | null;
  friends: { name: string; status: "pending" | "rewarded" | "blocked"; at: string }[];
  rewarded: number;
}

export interface AppNotification {
  id: string;
  kind: string;
  title: string;
  body: string;
  data: { bookingId?: string; issueId?: string } | null;
  readAt: string | null;
  createdAt: string;
}

export interface Summary {
  referralCode: string | null;
  wallet: number;
  addresses: number;
  favourites: number;
  businesses: BusinessRef[];
  email: string | null;
}

export type BusinessRole = "owner" | "site_manager" | "billing";

export interface BusinessRef {
  id: string;
  name: string;
  role: BusinessRole;
  siteIds: string[];
}

export interface BusinessOverview {
  id: string;
  name: string;
  myRole: BusinessRole;
  trn: string | null;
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
    nextVisit: { bookingId: string; ref: string; startAt: string; status: JobStatus } | null;
  }[];
  contracts: {
    id: string;
    ref: string;
    siteId: string;
    description: string;
    schedule: { days: number[]; startTime: string; durationMin: number; cleaners: number };
    visitPriceFils: number;
    startsOn: string;
    endsOn: string;
    status: "active" | "paused" | "ended";
    serviceEn: string;
    serviceEs: string;
  }[];
  members: { userId: string; role: BusinessRole; siteIds: string[]; name: string | null; phone: string | null }[];
  invites: { phone: string; role: BusinessRole; createdAt: string }[];
  invoices: {
    id: string;
    ref: string;
    periodStart: string;
    periodEnd: string;
    lines: { label: string; amountFils: number }[];
    subtotalFils: number;
    vatFils: number;
    totalFils: number;
    status: "issued" | "paid" | "void";
    dueOn: string;
  }[];
  upcoming: { id: string; ref: string; siteId: string | null; startAt: string; status: JobStatus; totalFils: number }[];
}
