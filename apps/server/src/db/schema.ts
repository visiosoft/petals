/**
 * Identity tables: users, admin sign-in, OTP codes, refresh tokens, audit log.
 * Business tables are in ./domain.ts (ARCHITECTURE.md §9).
 * Column names are snake_case in the database (drizzle `casing: "snake_case"`).
 */
import { sql } from "drizzle-orm";
import { bigint, index, integer, jsonb, pgEnum, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { ADMIN_ROLES } from "@petals/shared";
import { LOCALES } from "@petals/i18n";

export const userRole = pgEnum("user_role", ["customer", "partner", "admin"]);
export const userStatus = pgEnum("user_status", ["active", "pending", "suspended"]);
export const adminRole = pgEnum("admin_role", ADMIN_ROLES);
export const localeEnum = pgEnum("locale", LOCALES);
export const otpPurpose = pgEnum("otp_purpose", ["login_customer", "login_partner"]);

const timestamps = {
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
};

export const users = pgTable(
  "users",
  {
    id: uuid().primaryKey().defaultRandom(),
    role: userRole().notNull(),
    /** E.164. The same phone may have a customer account and a partner account. */
    phone: text(),
    email: text(),
    name: text(),
    locale: localeEnum().notNull().default("en"),
    status: userStatus().notNull().default("active"),
    lastLoginAt: timestamp({ withTimezone: true }),
    /** Set when the person deleted their account. The row stays, without personal details, so records still add up. */
    deletedAt: timestamp({ withTimezone: true }),
    /** Customers: their share code (e.g. MARIA25) and who referred them. */
    referralCode: text(),
    referredById: uuid(),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("users_role_phone_uq").on(t.role, t.phone).where(sql`${t.phone} is not null`),
    uniqueIndex("users_email_uq").on(t.email).where(sql`${t.email} is not null`),
    uniqueIndex("users_referral_code_uq").on(t.referralCode).where(sql`${t.referralCode} is not null`),
  ],
);

export const adminCredentials = pgTable("admin_credentials", {
  userId: uuid()
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  adminRole: adminRole().notNull(),
  passwordHash: text().notNull(),
  /** AES-256-GCM encrypted base32 TOTP secret. */
  totpSecretEnc: text(),
  totpEnabledAt: timestamp({ withTimezone: true }),
  /** Set when the admin turned two-step verification off for their own sign-in. */
  totpDisabledAt: timestamp({ withTimezone: true }),
  /** Last accepted TOTP time step — stops a code being used twice. */
  lastTotpStep: bigint({ mode: "number" }),
  failedAttempts: integer().notNull().default(0),
  lockedUntil: timestamp({ withTimezone: true }),
  /** HMAC of a one-time link for setting or resetting the password; cleared once used or expired. */
  resetTokenHash: text(),
  resetTokenExpiresAt: timestamp({ withTimezone: true }),
  ...timestamps,
});

/** One workspace-wide Gmail connection, used to send outgoing mail instead of SMTP. Single row, id "default". */
export const googleMailConnections = pgTable("google_mail_connections", {
  id: text().primaryKey().default("default"),
  email: text().notNull(),
  /** AES-256-GCM encrypted OAuth refresh token. */
  refreshTokenEnc: text().notNull(),
  connectedByUserId: uuid(),
  ...timestamps,
});

export const otpCodes = pgTable(
  "otp_codes",
  {
    id: uuid().primaryKey().defaultRandom(),
    phone: text().notNull(),
    purpose: otpPurpose().notNull(),
    /** HMAC-SHA256 of phone + purpose + code. The code itself is never stored. */
    codeHash: text().notNull(),
    /** Where the code was actually sent, when it went by email instead of text. */
    emailedTo: text(),
    attempts: integer().notNull().default(0),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    consumedAt: timestamp({ withTimezone: true }),
    ip: text(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("otp_codes_phone_idx").on(t.phone, t.purpose, t.createdAt), index("otp_codes_ip_idx").on(t.ip, t.createdAt)],
);

export const refreshTokens = pgTable(
  "refresh_tokens",
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** SHA-256 of the token. The token itself is never stored. */
    tokenHash: text().notNull(),
    /** All tokens from one sign-in share a family. Reusing a spent token revokes the whole family. */
    familyId: uuid().notNull(),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    revokedAt: timestamp({ withTimezone: true }),
    replacedById: uuid(),
    userAgent: text(),
    ip: text(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("refresh_tokens_hash_uq").on(t.tokenHash), index("refresh_tokens_user_idx").on(t.userId), index("refresh_tokens_family_idx").on(t.familyId)],
);

export const auditLog = pgTable(
  "audit_log",
  {
    id: uuid().primaryKey().defaultRandom(),
    actorId: uuid(),
    actorRole: text(),
    action: text().notNull(),
    entity: text(),
    entityId: text(),
    meta: jsonb(),
    ip: text(),
    at: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("audit_log_actor_idx").on(t.actorId, t.at), index("audit_log_entity_idx").on(t.entity, t.entityId)],
);

export type User = typeof users.$inferSelect;
export type AdminCredential = typeof adminCredentials.$inferSelect;

// Phases 1–5: catalog, bookings, partners, payments, support, business accounts.
export * from "./domain";
