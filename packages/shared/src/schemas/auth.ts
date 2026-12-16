import { z } from "zod";
import { normalizePhone } from "../phone";
import { LOCALES } from "@petals/i18n";
import { ADMIN_ROLES } from "../roles";

export const phoneSchema = z
  .string()
  .trim()
  .min(6, "invalid_phone")
  .max(20, "invalid_phone")
  .transform((value, ctx) => {
    const e164 = normalizePhone(value);
    if (!e164) {
      ctx.addIssue({ code: "custom", message: "invalid_phone" });
      return z.NEVER;
    }
    return e164;
  });

export const appRoleSchema = z.enum(["customer", "partner"]);
export type AppRole = z.infer<typeof appRoleSchema>;

export const localeSchema = z.enum(LOCALES);
export type Locale = z.infer<typeof localeSchema>;

export const otpRequestSchema = z.object({
  phone: phoneSchema,
  role: appRoleSchema,
  /** Language of the SMS. */
  locale: localeSchema.default("en"),
  /** Where to email the code if texting fails. Only used the first time this phone signs in, or when it has no email saved. */
  email: z.string().trim().toLowerCase().email().optional(),
});
export type OtpRequest = z.input<typeof otpRequestSchema>;

export const otpVerifySchema = z.object({
  phone: phoneSchema,
  role: appRoleSchema,
  code: z.string().regex(/^\d{6}$/, "code_must_be_6_digits"),
  /** Language chosen on the sign-in screen; saved on new accounts. */
  locale: localeSchema.optional(),
  deviceName: z.string().max(100).optional(),
});
export type OtpVerify = z.input<typeof otpVerifySchema>;

export const refreshSchema = z.object({
  refreshToken: z.string().min(20).optional(), // mobile sends it in the body; admin web uses an httpOnly cookie
});

export const adminLoginSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1).max(200),
});
export type AdminLogin = z.input<typeof adminLoginSchema>;

export const admin2faSchema = z.object({
  challengeToken: z.string().min(20),
  code: z.string().regex(/^\d{6}$/, "code_must_be_6_digits"),
});
export type Admin2fa = z.input<typeof admin2faSchema>;

export const adminForgotPasswordSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
});
export type AdminForgotPassword = z.input<typeof adminForgotPasswordSchema>;

export const adminResetPasswordSchema = z.object({
  token: z.string().min(20),
  password: z.string().min(10).max(200),
});
export type AdminResetPassword = z.input<typeof adminResetPasswordSchema>;

export const updateProfileSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  locale: localeSchema.optional(),
});

export const createAdminSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  name: z.string().trim().min(1).max(120),
  password: z.string().min(12, "password_min_12"),
  adminRole: z.enum(ADMIN_ROLES),
});

/** Shapes returned by the API, shared with the apps. */
export interface AuthTokens {
  accessToken: string;
  accessTokenExpiresAt: string;
  refreshToken?: string; // omitted for admin web (sent as cookie)
}

export interface PublicUser {
  id: string;
  role: "customer" | "partner" | "admin";
  phone: string | null;
  email: string | null;
  name: string | null;
  locale: Locale;
  status: "active" | "pending" | "suspended";
  adminRole?: (typeof ADMIN_ROLES)[number];
  isNew?: boolean;
}

export interface ApiError {
  error: { code: string; message: string; details?: unknown; retryAfterSeconds?: number };
}
