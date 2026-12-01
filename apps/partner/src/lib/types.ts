/** Response shapes of the partner API (read from apps/server/src/modules/*). */
import type { JobStatus } from "@petals/shared";

export type ApplicationStatus = "draft" | "submitted" | "changes_requested" | "approved" | "rejected";
export type DocumentType = "emirates_id_front" | "emirates_id_back" | "visa" | "health_card" | "selfie" | "driving_licence" | "training";

export interface PartnerDocument {
  id: string;
  type: DocumentType;
  status: "pending" | "approved" | "rejected";
  rejectReason: string | null;
  expiresOn: string | null;
  daysLeft: number | null;
  url: string;
}

export interface Availability {
  days: number[];
  from: string;
  to: string;
  maxJobsPerDay: number;
  maxKm: number;
  breakMin: number;
  autoAccept: boolean;
}

export interface PartnerStats {
  rating: number | null;
  ratingCount: number;
  jobsDone: number;
  onTimePct: number;
  acceptancePct: number;
  strikes90d: number;
  score: number;
  tier: string;
}

export interface PartnerProfile {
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
}

export interface Steps {
  about: boolean;
  documents: boolean;
  selfie: boolean;
  skills: boolean;
  bank: boolean;
  training: boolean;
}

export interface PartnerMe {
  userId: string;
  code: string;
  name: string | null;
  phone?: string;
  status?: string;
  applicationStatus: ApplicationStatus;
  reviewNote: string | null;
  profile: PartnerProfile;
  tier: string;
  online: boolean;
  availability: Availability;
  documents: PartnerDocument[];
  bank: { holderName: string; last4: string; bankName: string | null } | null;
  quizScore: number | null;
  steps: Steps;
  readyToSubmit: boolean;
  stats: PartnerStats | null;
}

export interface Offer {
  id: string;
  bookingId: string;
  ref: string;
  status: string;
  payoutFils: number;
  serviceEn: string;
  serviceEs: string;
  area: string;
  startAt: string;
  durationMin: number;
  cleaners: number;
  units: number | null;
  propertyType: string | null;
  bedrooms: number | null;
  bringSupplies: boolean;
  addons: { nameEn: string; nameEs: string }[];
  notes: string | null;
  distanceKm: number | null;
  etaMin: number | null;
  expiresAt: string;
}

export interface JobListItem {
  id: string;
  ref: string;
  status: JobStatus;
  serviceEn: string;
  serviceEs: string;
  startAt: string;
  endAt: string;
  durationMin: number;
  area: string;
  propertyType: string | null;
  bedrooms: number | null;
  cleaners: number;
  payoutFils: number;
  startedTripAt: string | null;
  checkedInAt: string | null;
  completedAt: string | null;
}

export interface ChecklistItem {
  id: string;
  room: string;
  task: string;
  isAddon: boolean;
  done: boolean;
  skippedReason: string | null;
}

export interface JobPhoto {
  id: string;
  kind: "before" | "after" | "evidence";
  room: string;
  url: string;
  createdAt: string;
}

export interface ExtraCharge {
  id: string;
  description: string;
  amountFils: number;
  vatFils: number;
  note: string | null;
  status: "pending" | "approved" | "declined" | "paid";
  photoUrl: string | null;
  createdAt: string;
}

export interface Gaps {
  openTasks: { id: string; room: string; task: string }[];
  missingAfterPhotos: string[];
}

export interface PriceItem {
  id: string;
  nameEn: string;
  nameEs: string;
  priceFils: number;
  partnerShareFils: number;
  onSiteOnly: boolean;
}

export interface JobDetail {
  id: string;
  ref: string;
  status: JobStatus;
  service: { id: string; slug: string; nameEn: string; nameEs: string; pricingModel: string } | null;
  startAt: string;
  endAt: string;
  durationMin: number;
  cleaners: number;
  units: number | null;
  propertyType: string | null;
  bedrooms: number | null;
  bringSupplies: boolean;
  notes: string | null;
  address: { label?: string; line1?: string; area?: string; city?: string; accessNotes?: string | null; lat: number; lng: number };
  addons: { id: string; nameEn: string; nameEs: string; priceFils: number }[];
  partners: { id: string; name: string | null; slot: number; checkedInAt: string | null; checkInDistanceM: number | null; checkInFlagged: boolean | null; completedAt: string | null }[];
  checklist: ChecklistItem[];
  photos: JobPhoto[];
  extraCharges: ExtraCharge[];
  lateMinutes: number | null;
  completedAt: string | null;
  customer: { name: string };
  payoutFils: number;
  myAssignment: { slot: number; startedTripAt: string | null; checkedInAt: string | null; completedAt: string | null };
  rating: { stars: number; comment: string | null } | null;
  gaps?: Gaps | null;
  priceList?: PriceItem[];
}

export interface JobAction<R = unknown> {
  result: R;
  job: JobDetail;
}

export interface Earnings {
  period: "today" | "week" | "month";
  from: string;
  jobs: number;
  jobPayFils: number;
  tipsFils: number;
  bonusFils: number;
  deductionsFils: number;
  totalFils: number;
  byDay: Record<string, number>;
  availableFils: number;
  cashHeldFils: number;
}

export interface Payout {
  id: string;
  amountFils: number;
  method: string;
  bankReference: string | null;
  note: string | null;
  paidAt: string;
}

export interface RatingItem {
  stars: number;
  comment: string | null;
  createdAt: string;
  customer: string | null;
}

export interface TimeOff {
  id: string;
  fromDate: string;
  toDate: string;
  note: string | null;
}

export interface Incident {
  id: string;
  ref: string;
  type: string;
  status: "open" | "waiting_customer" | "resolved" | "escalated";
  description: string;
  bookingRef: string | null;
  createdAt: string;
}

export interface ChatMessage {
  id: string;
  bookingId: string;
  senderId: string;
  senderRole: string;
  body: string;
  createdAt: string;
}

export interface SosEvent {
  id: string;
  status: "active" | "cancelled" | "resolved";
  lat: number | null;
  lng: number | null;
  bookingId: string | null;
  createdAt: string;
}

export interface Catalog {
  services: { slug: string; nameEn: string; nameEs: string; category: "home" | "business" }[];
  zones: { id: string; slug: string; nameEn: string; nameEs: string }[];
}

export interface QuizQuestion {
  q: string;
  options: string[];
}

export interface QuizResult {
  score: number;
  total: number;
  passed: boolean;
  correct: number[];
}

export interface NotificationItem {
  id: string;
  kind: string;
  title: string;
  body: string;
  data: Record<string, unknown> | null;
  readAt: string | null;
  createdAt: string;
}
