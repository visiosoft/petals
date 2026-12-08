import { isValidAccountNumber, isValidRoutingNumber, normalizeDigits, normalizePhone } from "@petals/shared";
import { and, asc, count, desc, eq, gte, inArray, lt, lte, sql } from "drizzle-orm";
import type { AdminRole } from "@petals/shared";
import type { AppContext } from "../../context";
import {
  jobAssignments,
  bookings,
  ledgerEntries,
  partnerBankAccounts,
  partnerDocuments,
  partnerProfiles,
  partnerStrikes,
  partnerTimeOff,
  payouts,
  ratings,
  sosEvents,
  staffNotes,
  uploads,
  users,
  zones,
} from "../../db/schema";
import { decrypt, encrypt } from "../../lib/crypto";
import { AppError } from "../../lib/errors";
import { nextPartnerCode } from "../../lib/refs";
import { addDays, localDayStart, localParts, fromLocal } from "../../lib/time";
import { REQUIRED_DOCUMENTS } from "../catalog/availability.service";
import { notify } from "../notifications/notify";
import { audit } from "../auth/admin.service";
import { balance, entries, post } from "../money/ledger.service";
import { activeJobs } from "../jobs/presence";

export const DOCUMENT_TYPES = ["id_front", "id_back", "work_authorization", "selfie", "driving_licence", "training"] as const;
export type DocumentType = (typeof DOCUMENT_TYPES)[number];
const DOC_NAMES: Record<string, string> = {
  id_front: "Driver's license or state ID",
  id_back: "Driver's license or state ID",
  work_authorization: "Work authorization",
  driving_licence: "Driver's license",
  selfie: "Selfie",
  training: "Training certificate",
};
const DOC_NAMES_ES: Record<string, string> = {
  id_front: "licencia de conducir o identificación estatal",
  id_back: "licencia de conducir o identificación estatal",
  work_authorization: "autorización de trabajo",
  driving_licence: "licencia de conducir",
  selfie: "selfie",
  training: "certificado de formación",
};

/** Training quiz (design: 5 questions). Answers are option indexes. */
export const QUIZ = [
  { q: "A customer asks you to clean the oven, but it wasn't booked. What do you do?", options: ["Do it and ask for cash", "Send an extra-charge request in the app", "Say no and leave it"], answer: 1 },
  { q: "When do you take before photos?", options: ["After cleaning", "Right after checking in, before you start", "Only if the customer asks"], answer: 1 },
  { q: "You're running late. What do you do?", options: ["Nothing, just arrive", "Tap 'Running late' in the app", "Cancel the job"], answer: 1 },
  { q: "You break something by accident. What do you do?", options: ["Hide it", "Tell the customer and report an incident in the app", "Leave a note"], answer: 1 },
  { q: "You feel unsafe at a job. What do you do?", options: ["Press SOS and leave if you need to", "Finish the job first", "Call a friend"], answer: 0 },
] as const;

/** Creates the partner profile on first sign-in. */
export async function ensurePartnerProfile(ctx: AppContext, userId: string) {
  const existing = await ctx.db.query.partnerProfiles.findFirst({ where: eq(partnerProfiles.userId, userId) });
  if (existing) return existing;
  const code = await nextPartnerCode(ctx.db);
  const [row] = await ctx.db.insert(partnerProfiles).values({ userId, code }).onConflictDoNothing().returning();
  return row ?? (await ctx.db.query.partnerProfiles.findFirst({ where: eq(partnerProfiles.userId, userId) }))!;
}

/**
 * The store reviewer gets an approved account straight away. It has no skills or service
 * areas, so it is never offered a real customer's job.
 */
export async function approveReviewPartner(ctx: AppContext, userId: string) {
  await ctx.db.update(users).set({ name: "Store Reviewer", status: "active" }).where(eq(users.id, userId));
  await ctx.db.update(partnerProfiles).set({ fullName: "Store Reviewer", applicationStatus: "approved" }).where(eq(partnerProfiles.userId, userId));
}

/**
 * The office adds a cleaner. They sign in to the partner app with this number, finish sign-up
 * (documents, bank, training) and are approved like any other applicant.
 */
export async function addPartner(ctx: AppContext, admin: { id: string; adminRole: AdminRole }, input: { name: string; phone: string; locale: "en" | "es" }) {
  const phone = normalizePhone(input.phone);
  if (!phone) throw new AppError(400, "invalid_phone", "Enter a valid phone number");
  const [user] = await ctx.db.insert(users).values({ role: "partner", phone, name: input.name, locale: input.locale, status: "pending" }).onConflictDoNothing().returning();
  if (!user) throw new AppError(409, "phone_taken", "A partner with this number already exists");
  await ensurePartnerProfile(ctx, user.id);
  await ctx.db.update(partnerProfiles).set({ fullName: input.name }).where(eq(partnerProfiles.userId, user.id));
  await audit(ctx, { actorId: admin.id, actorRole: admin.adminRole, action: "partner.added", entity: "user", entityId: user.id });
  return { id: user.id };
}

async function requirePartner(ctx: AppContext, partnerId: string) {
  const p = await ctx.db.query.partnerProfiles.findFirst({ where: eq(partnerProfiles.userId, partnerId) });
  if (!p) throw new AppError(404, "not_found", "Partner not found");
}

export async function officeUpdatePartner(ctx: AppContext, admin: { id: string; adminRole: AdminRole }, partnerId: string, input: Parameters<typeof updatePartnerProfile>[2]) {
  await requirePartner(ctx, partnerId);
  const me = await updatePartnerProfile(ctx, partnerId, input);
  await audit(ctx, { actorId: admin.id, actorRole: admin.adminRole, action: "partner.office_profile", entity: "partner", entityId: partnerId });
  return me;
}

export async function officeAddDocument(ctx: AppContext, admin: { id: string; adminRole: AdminRole }, partnerId: string, input: { type: DocumentType; fileKey: string; expiresOn?: string | null }) {
  await requirePartner(ctx, partnerId);
  const me = await addDocument(ctx, partnerId, input, admin.id);
  await audit(ctx, { actorId: admin.id, actorRole: admin.adminRole, action: "partner.office_document", entity: "partner", entityId: partnerId, meta: { type: input.type } });
  return me;
}

/** Everything the partner app needs to show sign-up progress or the profile. */
export async function partnerMe(ctx: AppContext, userId: string) {
  const p = await ensurePartnerProfile(ctx, userId);
  const user = await ctx.db.query.users.findFirst({ where: eq(users.id, userId) });
  const docs = await ctx.db.select().from(partnerDocuments).where(eq(partnerDocuments.partnerId, userId)).orderBy(desc(partnerDocuments.createdAt));
  const latestDocs = DOCUMENT_TYPES.map((t) => docs.find((d) => d.type === t)).filter(Boolean) as typeof docs;
  const bank = await ctx.db.query.partnerBankAccounts.findFirst({ where: eq(partnerBankAccounts.partnerId, userId) });
  const today = localParts(ctx.now()).date;
  const steps = {
    about: !!(p.fullName && p.dateOfBirth && p.nationality && p.homeArea),
    documents: REQUIRED_DOCUMENTS.every((t) => latestDocs.some((d) => d.type === t && d.status !== "rejected")),
    selfie: latestDocs.some((d) => d.type === "selfie" && d.status !== "rejected"),
    skills: p.skills.length > 0 && p.zoneIds.length > 0,
    bank: !!bank,
    training: (p.quizScore ?? 0) >= 4,
  };
  return {
    userId,
    code: p.code,
    name: user?.name ?? p.fullName,
    phone: user?.phone,
    status: user?.status,
    applicationStatus: p.applicationStatus,
    reviewNote: p.reviewNote,
    profile: {
      fullName: p.fullName,
      dateOfBirth: p.dateOfBirth,
      nationality: p.nationality,
      languages: p.languages,
      homeArea: p.homeArea,
      homeLat: p.homeLat,
      homeLng: p.homeLng,
      skills: p.skills,
      zoneIds: p.zoneIds,
      hasTransport: p.hasTransport,
      emergencyContact: p.emergencyContact,
    },
    tier: p.tier,
    online: p.online,
    /** Travelling to or working a job: the app keeps sharing location even if offline. */
    onJob: (await activeJobs(ctx, userId)).length > 0,
    availability: p.availability,
    documents: latestDocs.map((d) => ({
      id: d.id,
      type: d.type,
      status: d.status,
      rejectReason: d.rejectReason,
      expiresOn: d.expiresOn,
      daysLeft: d.expiresOn ? Math.round((Date.parse(d.expiresOn) - Date.parse(today)) / 86_400_000) : null,
      url: ctx.storage.url(d.fileKey),
    })),
    bank: bank ? { holderName: bank.holderName, last4: bank.ibanLast4, bankName: bank.bankName } : null,
    quizScore: p.quizScore,
    steps,
    readyToSubmit: Object.values(steps).every(Boolean),
    stats: await partnerStats(ctx, userId),
  };
}

export async function updatePartnerProfile(
  ctx: AppContext,
  userId: string,
  input: Partial<{ fullName: string; dateOfBirth: string; nationality: string; languages: string[]; homeArea: string; homeLat: number; homeLng: number; skills: string[]; zoneIds: string[]; hasTransport: boolean; emergencyContact: string }>,
) {
  await ensurePartnerProfile(ctx, userId);
  if (input.zoneIds?.length) {
    const found = await ctx.db.select({ id: zones.id }).from(zones).where(inArray(zones.id, input.zoneIds));
    if (found.length !== input.zoneIds.length) throw new AppError(400, "invalid_zone", "Unknown area");
  }
  const p = await ctx.db.query.partnerProfiles.findFirst({ where: eq(partnerProfiles.userId, userId) });
  // Skills and areas can change any time; identity details only before approval.
  const identityLocked = p?.applicationStatus === "approved";
  const { fullName, dateOfBirth, nationality, ...rest } = input;
  await ctx.db
    .update(partnerProfiles)
    .set({ ...rest, ...(!identityLocked && { fullName, dateOfBirth, nationality }) })
    .where(eq(partnerProfiles.userId, userId));
  if (fullName && !identityLocked) await ctx.db.update(users).set({ name: fullName }).where(eq(users.id, userId));
  return partnerMe(ctx, userId);
}

export async function addDocument(ctx: AppContext, userId: string, input: { type: DocumentType; fileKey: string; expiresOn?: string | null }, uploadedBy = userId) {
  const upload = await ctx.db.query.uploads.findFirst({ where: eq(uploads.key, input.fileKey) });
  if (!upload || upload.ownerId !== uploadedBy) throw new AppError(400, "invalid_upload", "Upload the photo first");
  if (input.type === "id_back" && !input.expiresOn) throw new AppError(400, "expiry_required", "Enter the expiry date");
  const today = localParts(ctx.now()).date;
  if (input.expiresOn && input.expiresOn < today) throw new AppError(400, "document_expired", "This document has expired");
  await ctx.db.insert(partnerDocuments).values({ partnerId: userId, type: input.type, fileKey: input.fileKey, expiresOn: input.expiresOn ?? null, createdAt: ctx.now() });
  const p = await ctx.db.query.partnerProfiles.findFirst({ where: eq(partnerProfiles.userId, userId) });
  if (p?.applicationStatus === "approved") ctx.bus.emit("admin", "alert", { type: "document_uploaded", partnerId: userId, documentType: input.type });
  return partnerMe(ctx, userId);
}

export async function setBankAccount(ctx: AppContext, userId: string, input: { holderName: string; routingNumber: string; accountNumber: string }) {
  if (!isValidRoutingNumber(input.routingNumber)) throw new AppError(400, "invalid_routing_number", "That routing number isn't valid");
  if (!isValidAccountNumber(input.accountNumber)) throw new AppError(400, "invalid_account_number", "That account number isn't valid");
  const routing = normalizeDigits(input.routingNumber);
  const account = normalizeDigits(input.accountNumber);
  // The "iban" columns hold the encrypted routing and account numbers, and the account's last 4 digits.
  const values = { holderName: input.holderName.trim(), ibanEnc: encrypt(`${routing}:${account}`, ctx.config.dataEncryptionKey), ibanLast4: account.slice(-4), bankName: null };
  await ctx.db.insert(partnerBankAccounts).values({ partnerId: userId, ...values }).onConflictDoUpdate({ target: partnerBankAccounts.partnerId, set: values });
  return { holderName: values.holderName, last4: values.ibanLast4, bankName: values.bankName };
}

/** Full bank details for Finance when paying out (audited). */
export async function revealBankAccount(ctx: AppContext, partnerId: string, admin: { id: string; adminRole: AdminRole }) {
  if (!["finance", "super_admin"].includes(admin.adminRole)) throw new AppError(403, "forbidden", "Only Finance can see bank details");
  const bank = await ctx.db.query.partnerBankAccounts.findFirst({ where: eq(partnerBankAccounts.partnerId, partnerId) });
  if (!bank) throw new AppError(404, "not_found", "No bank account");
  await audit(ctx, { actorId: admin.id, actorRole: admin.adminRole, action: "partner.bank_viewed", entity: "partner", entityId: partnerId });
  const [routingNumber, accountNumber] = decrypt(bank.ibanEnc, ctx.config.dataEncryptionKey).split(":") as [string, string];
  return { holderName: bank.holderName, routingNumber, accountNumber, bankName: bank.bankName };
}

export async function submitQuiz(ctx: AppContext, userId: string, answers: number[]) {
  const score = QUIZ.reduce((s, q, i) => s + (answers[i] === q.answer ? 1 : 0), 0);
  await ctx.db.update(partnerProfiles).set({ quizScore: score }).where(eq(partnerProfiles.userId, userId));
  return { score, total: QUIZ.length, passed: score >= 4, correct: QUIZ.map((q) => q.answer) };
}

export async function submitApplication(ctx: AppContext, userId: string) {
  const me = await partnerMe(ctx, userId);
  if (!me.readyToSubmit) throw new AppError(400, "application_incomplete", "Finish every step first", { details: me.steps });
  if (me.applicationStatus === "approved") return me;
  await ctx.db.update(partnerProfiles).set({ applicationStatus: "submitted", reviewNote: null }).where(eq(partnerProfiles.userId, userId));
  ctx.bus.emit("admin", "alert", { type: "application", partnerId: userId });
  return partnerMe(ctx, userId);
}

// ── Admin review ─────────────────────────────────────────────────────────────

export async function reviewApplication(
  ctx: AppContext,
  admin: { id: string; adminRole: AdminRole },
  partnerId: string,
  input: { decision: "approve" | "request_changes" | "reject"; note?: string; rejectedDocuments?: { id: string; reason: string }[]; tier?: string },
) {
  const p = await ctx.db.query.partnerProfiles.findFirst({ where: eq(partnerProfiles.userId, partnerId) });
  if (!p) throw new AppError(404, "not_found", "Partner not found");
  const now = ctx.now();
  if (input.decision === "approve") {
    await ctx.db.update(partnerProfiles).set({ applicationStatus: "approved", reviewNote: input.note ?? null, reviewedBy: admin.id, reviewedAt: now, tier: input.tier ?? (p.tier === "bronze" ? "silver" : p.tier) }).where(eq(partnerProfiles.userId, partnerId));
    await ctx.db.update(partnerDocuments).set({ status: "approved" }).where(and(eq(partnerDocuments.partnerId, partnerId), eq(partnerDocuments.status, "pending")));
    await ctx.db.update(users).set({ status: "active" }).where(eq(users.id, partnerId));
    await notify(ctx, partnerId, "application_approved");
  } else {
    if (!input.note) throw new AppError(400, "note_required", "Tell the applicant why");
    for (const d of input.rejectedDocuments ?? []) {
      await ctx.db.update(partnerDocuments).set({ status: "rejected", rejectReason: d.reason }).where(and(eq(partnerDocuments.id, d.id), eq(partnerDocuments.partnerId, partnerId)));
    }
    const status = input.decision === "reject" ? "rejected" : "changes_requested";
    await ctx.db.update(partnerProfiles).set({ applicationStatus: status, reviewNote: input.note, reviewedBy: admin.id, reviewedAt: now, online: false }).where(eq(partnerProfiles.userId, partnerId));
    await notify(ctx, partnerId, input.decision === "reject" ? "application_rejected" : "application_changes", { note: input.note });
  }
  await audit(ctx, { actorId: admin.id, actorRole: admin.adminRole, action: `partner.${input.decision}`, entity: "partner", entityId: partnerId, meta: { note: input.note } });
  ctx.bus.emit(`user:${partnerId}`, "partner.updated", {});
}

// ── Working ──────────────────────────────────────────────────────────────────

export async function setOnline(ctx: AppContext, userId: string, online: boolean, at?: { lat: number; lng: number }) {
  const p = await ensurePartnerProfile(ctx, userId);
  if (online) {
    if (p.applicationStatus !== "approved") throw new AppError(403, "not_approved", "You can go online once you're approved");
    const today = localParts(ctx.now()).date;
    const expired = await ctx.db
      .select({ type: partnerDocuments.type })
      .from(partnerDocuments)
      .where(and(eq(partnerDocuments.partnerId, userId), lt(partnerDocuments.expiresOn, today), inArray(partnerDocuments.type, [...REQUIRED_DOCUMENTS])));
    const latest = await ctx.db.select().from(partnerDocuments).where(eq(partnerDocuments.partnerId, userId)).orderBy(desc(partnerDocuments.createdAt));
    const reallyExpired = expired.filter((e) => {
      const newest = latest.find((d) => d.type === e.type);
      return newest?.expiresOn && newest.expiresOn < today;
    });
    if (reallyExpired.length) throw new AppError(403, "document_expired", `Upload a valid ${DOC_NAMES[reallyExpired[0]!.type]} to go online`);
  }
  await ctx.db
    .update(partnerProfiles)
    .set({ online, lastSeenAt: ctx.now(), ...(at && { lastLat: at.lat, lastLng: at.lng }) })
    .where(eq(partnerProfiles.userId, userId));
  ctx.bus.emit("admin", "partner.status", { partnerId: userId, online });
  return { online };
}

export async function setAvailability(ctx: AppContext, userId: string, availability: { days: number[]; from: string; to: string; maxJobsPerDay: number; maxKm: number; breakMin: number; autoAccept: boolean }) {
  if (availability.from >= availability.to) throw new AppError(400, "invalid_hours", "End time must be after start time");
  await ctx.db.update(partnerProfiles).set({ availability }).where(eq(partnerProfiles.userId, userId));
  return availability;
}

export async function addTimeOff(ctx: AppContext, userId: string, input: { fromDate: string; toDate: string; note?: string }) {
  if (input.toDate < input.fromDate) throw new AppError(400, "invalid_dates", "End date is before start date");
  const [row] = await ctx.db.insert(partnerTimeOff).values({ partnerId: userId, ...input }).returning();
  return row!;
}

export async function listTimeOff(ctx: AppContext, userId: string) {
  return ctx.db.select().from(partnerTimeOff).where(and(eq(partnerTimeOff.partnerId, userId), gte(partnerTimeOff.toDate, localParts(ctx.now()).date))).orderBy(asc(partnerTimeOff.fromDate));
}

export async function removeTimeOff(ctx: AppContext, userId: string, id: string) {
  await ctx.db.delete(partnerTimeOff).where(and(eq(partnerTimeOff.id, id), eq(partnerTimeOff.partnerId, userId)));
}

// ── Performance and earnings ─────────────────────────────────────────────────

export async function partnerStats(ctx: AppContext, userId: string) {
  const p = await ctx.db.query.partnerProfiles.findFirst({ where: eq(partnerProfiles.userId, userId) });
  if (!p) return null;
  const since = new Date(ctx.now().getTime() - 90 * 86_400_000);
  const [strikes] = await ctx.db.select({ n: count() }).from(partnerStrikes).where(and(eq(partnerStrikes.partnerId, userId), gte(partnerStrikes.createdAt, since)));
  const rating = p.ratingCount ? Math.round((p.ratingSum / p.ratingCount) * 10) / 10 : null;
  const onTime = p.jobsDone ? Math.max(0, Math.round(((p.jobsDone - p.lateArrivals) / p.jobsDone) * 100)) : 100;
  const acceptance = p.offersReceived ? Math.round((p.offersAccepted / p.offersReceived) * 100) : 100;
  // Performance score: rating 40, on time 30, acceptance 20, no strikes 10.
  const score = Math.round((rating ? ((rating - 3) / 2) * 40 : 30) + (onTime / 100) * 30 + (acceptance / 100) * 20 + Math.max(0, 10 - (strikes?.n ?? 0) * 5));
  return { rating, ratingCount: p.ratingCount, jobsDone: p.jobsDone, onTimePct: onTime, acceptancePct: acceptance, strikes90d: strikes?.n ?? 0, score: Math.max(0, Math.min(100, score)), tier: p.tier };
}

export async function earningsSummary(ctx: AppContext, userId: string, period: "today" | "week" | "month") {
  const now = ctx.now();
  const todayStart = localDayStart(now);
  const local = localParts(now);
  const from =
    period === "today" ? todayStart : period === "week" ? fromLocal(addDays(local.date, -local.dow)) : fromLocal(`${local.date.slice(0, 8)}01`);
  const rows = await entries(ctx, "partner_earnings", userId, { from });
  const by = (kind: string) => rows.filter((r) => r.kind === kind).reduce((s, r) => s + r.amountFils, 0);
  const jobs = rows.filter((r) => r.kind === "job_pay").length;
  const days: Record<string, number> = {};
  for (const r of rows) {
    if (r.kind === "payout") continue;
    const d = localParts(r.createdAt).date;
    days[d] = (days[d] ?? 0) + r.amountFils;
  }
  const cashHeld = await balance(ctx, "partner_cash", userId);
  return {
    period,
    from,
    jobs,
    jobPayFils: by("job_pay") + by("extra_share"),
    tipsFils: by("tip"),
    bonusFils: by("bonus"),
    deductionsFils: by("deduction"),
    totalFils: rows.filter((r) => r.kind !== "payout").reduce((s, r) => s + r.amountFils, 0),
    byDay: days,
    availableFils: (await balance(ctx, "partner_earnings", userId)) - cashHeld,
    cashHeldFils: cashHeld,
  };
}

export async function partnerPayouts(ctx: AppContext, userId: string) {
  return ctx.db.select().from(payouts).where(eq(payouts.partnerId, userId)).orderBy(desc(payouts.paidAt)).limit(50);
}

export async function recentRatings(ctx: AppContext, userId: string) {
  return ctx.db
    .select({ stars: ratings.stars, comment: ratings.comment, createdAt: ratings.createdAt, customer: users.name })
    .from(ratings)
    .innerJoin(users, eq(users.id, ratings.customerId))
    .where(eq(ratings.partnerId, userId))
    .orderBy(desc(ratings.createdAt))
    .limit(10);
}

// ── Documents expiry (daily job) ─────────────────────────────────────────────

export async function documentExpiryJob(ctx: AppContext) {
  const today = localParts(ctx.now()).date;
  const docs = await ctx.db
    .select()
    .from(partnerDocuments)
    .where(and(lte(partnerDocuments.expiresOn, addDays(today, 30)), inArray(partnerDocuments.status, ["approved", "pending"])));
  // Only the newest document of each type counts.
  const newest = new Map<string, (typeof docs)[number]>();
  const all = await ctx.db.select().from(partnerDocuments).orderBy(desc(partnerDocuments.createdAt));
  for (const d of all) if (!newest.has(`${d.partnerId}:${d.type}`)) newest.set(`${d.partnerId}:${d.type}`, d);
  for (const d of docs) {
    if (newest.get(`${d.partnerId}:${d.type}`)?.id !== d.id || !d.expiresOn) continue;
    const daysLeft = Math.round((Date.parse(d.expiresOn) - Date.parse(today)) / 86_400_000);
    const owner = await ctx.db.query.users.findFirst({ where: eq(users.id, d.partnerId), columns: { locale: true } });
    const name = (owner?.locale === "es" ? DOC_NAMES_ES : DOC_NAMES)[d.type] ?? d.type;
    if (daysLeft < 0) {
      if (!d.remindersSent.includes(0)) {
        await ctx.db.update(partnerDocuments).set({ remindersSent: [...d.remindersSent, 0] }).where(eq(partnerDocuments.id, d.id));
        await ctx.db.update(partnerProfiles).set({ online: false }).where(eq(partnerProfiles.userId, d.partnerId));
        await notify(ctx, d.partnerId, "document_expired", { document: name });
        ctx.bus.emit("admin", "alert", { type: "document_expired", partnerId: d.partnerId, documentType: d.type });
      }
      continue;
    }
    const due = [30, 14, 3].find((n) => daysLeft <= n && !d.remindersSent.includes(n));
    if (due) {
      await ctx.db.update(partnerDocuments).set({ remindersSent: [...d.remindersSent, ...[30, 14, 3].filter((n) => n >= due)] }).where(eq(partnerDocuments.id, d.id));
      await notify(ctx, d.partnerId, "document_expiring", { document: name, days: daysLeft });
    }
  }
}

// ── Safety ───────────────────────────────────────────────────────────────────

export async function raiseSos(ctx: AppContext, partnerId: string, input: { bookingId?: string | null; lat?: number; lng?: number }) {
  const [row] = await ctx.db.insert(sosEvents).values({ partnerId, bookingId: input.bookingId ?? null, lat: input.lat, lng: input.lng, createdAt: ctx.now() }).returning();
  const user = await ctx.db.query.users.findFirst({ where: eq(users.id, partnerId) });
  ctx.bus.emit("admin", "alert", { type: "sos", sosId: row!.id, partnerId, name: user?.name, phone: user?.phone, lat: input.lat, lng: input.lng, bookingId: input.bookingId });
  ctx.logger.warn({ sosId: row!.id, partnerId }, "SOS raised");
  return row!;
}

export async function closeSos(ctx: AppContext, sosId: string, by: { id: string; role: "partner" | "admin" }, note?: string) {
  const [row] = await ctx.db
    .update(sosEvents)
    .set({ status: by.role === "partner" ? "cancelled" : "resolved", resolvedBy: by.id, resolvedAt: ctx.now(), note })
    .where(and(eq(sosEvents.id, sosId), eq(sosEvents.status, "active"), ...(by.role === "partner" ? [eq(sosEvents.partnerId, by.id)] : [])))
    .returning();
  if (!row) throw new AppError(404, "not_found", "No active alert");
  ctx.bus.emit("admin", "alert.resolved", { type: "sos", sosId });
  return row;
}

// ── Admin views ──────────────────────────────────────────────────────────────

export async function adminPartnerList(ctx: AppContext, filter: "all" | "queue" | "suspended" | "expiring", search?: string) {
  const rows = await ctx.db
    .select({ p: partnerProfiles, u: users })
    .from(partnerProfiles)
    .innerJoin(users, eq(users.id, partnerProfiles.userId))
    .orderBy(asc(partnerProfiles.createdAt));
  const today = localParts(ctx.now()).date;
  const expiring = await ctx.db
    .select({ partnerId: partnerDocuments.partnerId, type: partnerDocuments.type, expiresOn: partnerDocuments.expiresOn })
    .from(partnerDocuments)
    .where(lte(partnerDocuments.expiresOn, addDays(today, 30)));
  const expSet = new Set(expiring.map((e) => e.partnerId));
  const q = search?.trim().toLowerCase();
  return rows
    .filter(({ p, u }) => {
      if (filter === "queue") return p.applicationStatus === "submitted";
      if (filter === "suspended") return u.status === "suspended";
      if (filter === "expiring") return expSet.has(p.userId);
      return true;
    })
    .filter(({ p, u }) => !q || [u.name, u.phone, p.code, p.fullName].some((v) => v?.toLowerCase().includes(q)))
    .map(({ p, u }) => ({
      id: u.id,
      code: p.code,
      name: u.name ?? p.fullName,
      phone: u.phone,
      status: u.status,
      applicationStatus: p.applicationStatus,
      tier: p.tier,
      skills: p.skills,
      zoneIds: p.zoneIds,
      online: p.online,
      rating: p.ratingCount ? Math.round((p.ratingSum / p.ratingCount) * 10) / 10 : null,
      jobsDone: p.jobsDone,
      appliedAt: p.createdAt,
      quizScore: p.quizScore,
      expiringDocuments: expiring.filter((e) => e.partnerId === u.id).map((e) => ({ type: e.type, expiresOn: e.expiresOn })),
    }));
}

export async function adminPartnerDetail(ctx: AppContext, partnerId: string) {
  const me = await partnerMe(ctx, partnerId);
  const strikes = await ctx.db.select().from(partnerStrikes).where(eq(partnerStrikes.partnerId, partnerId)).orderBy(desc(partnerStrikes.createdAt));
  const notes = await ctx.db.select().from(staffNotes).where(and(eq(staffNotes.entity, "partner"), eq(staffNotes.entityId, partnerId))).orderBy(desc(staffNotes.createdAt));
  const recentJobs = await ctx.db
    .select({ b: bookings, a: jobAssignments, stars: ratings.stars })
    .from(jobAssignments)
    .innerJoin(bookings, eq(bookings.id, jobAssignments.bookingId))
    .leftJoin(ratings, eq(ratings.bookingId, bookings.id))
    .where(eq(jobAssignments.partnerId, partnerId))
    .orderBy(desc(bookings.startAt))
    .limit(20);
  const monthStart = fromLocal(`${localParts(ctx.now()).date.slice(0, 8)}01`);
  const [earned] = await ctx.db
    .select({ total: sql<string>`coalesce(sum(${ledgerEntries.amountFils}), 0)` })
    .from(ledgerEntries)
    .where(and(eq(ledgerEntries.account, "partner_earnings"), eq(ledgerEntries.ownerId, partnerId), gte(ledgerEntries.createdAt, monthStart), sql`${ledgerEntries.kind} <> 'payout'`));
  return {
    ...me,
    strikes,
    notes,
    earnedThisMonthFils: Number(earned?.total ?? 0),
    balanceFils: await balance(ctx, "partner_earnings", partnerId),
    cashHeldFils: await balance(ctx, "partner_cash", partnerId),
    recentJobs: recentJobs.map(({ b, a, stars }) => ({ bookingId: b.id, ref: b.ref, startAt: b.startAt, status: b.status, durationMin: b.durationMin, area: (b.addressSnapshot as { area?: string }).area, payoutFils: a.payoutFils, active: a.active, stars })),
  };
}

export async function addStrike(ctx: AppContext, adminId: string, partnerId: string, reason: string, bookingId?: string) {
  const [row] = await ctx.db.insert(partnerStrikes).values({ partnerId, reason, bookingId, createdBy: adminId, createdAt: ctx.now() }).returning();
  await audit(ctx, { actorId: adminId, actorRole: "admin", action: "partner.strike", entity: "partner", entityId: partnerId, meta: { reason } });
  return row!;
}

export async function setSuspended(ctx: AppContext, adminId: string, partnerId: string, suspended: boolean, reason?: string) {
  await ctx.db.update(users).set({ status: suspended ? "suspended" : "active" }).where(eq(users.id, partnerId));
  if (suspended) await ctx.db.update(partnerProfiles).set({ online: false }).where(eq(partnerProfiles.userId, partnerId));
  await audit(ctx, { actorId: adminId, actorRole: "admin", action: suspended ? "partner.suspend" : "partner.unsuspend", entity: "partner", entityId: partnerId, meta: { reason } });
}

export async function addPartnerDeduction(ctx: AppContext, adminId: string, partnerId: string, amountFils: number, reason: string, bookingId?: string) {
  return post(ctx, { account: "partner_earnings", ownerId: partnerId, amountFils: -Math.abs(amountFils), kind: "deduction", note: reason, bookingId, createdById: adminId });
}

export async function addPartnerBonus(ctx: AppContext, adminId: string, partnerId: string, amountFils: number, reason: string) {
  return post(ctx, { account: "partner_earnings", ownerId: partnerId, amountFils: Math.abs(amountFils), kind: "bonus", note: reason, createdById: adminId });
}

export const docName = (t: string) => DOC_NAMES[t] ?? t;
