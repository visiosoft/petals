import type {
  Admin2fa,
  AdminForgotPassword,
  AdminLogin,
  AdminResetPassword,
  ApiError,
  AuthTokens,
  OtpRequest,
  OtpVerify,
  PublicUser,
} from "@petals/shared";
import { tokenForRetry } from "./session";

/** Thrown for any non-2xx response. `code` matches the server's error codes and the i18n `error.*` keys. */
export class ApiRequestError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly retryAfterSeconds?: number,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = "ApiRequestError";
  }
}

export interface ApiClientOptions {
  baseUrl: string;
  /** Returns the current access token, if any. */
  getAccessToken?: () => string | null | undefined;
  /** Called on a 401 to try a refresh once. Return the new access token or null. */
  onUnauthorized?: () => Promise<string | null>;
  /** "include" for the admin web (refresh cookie), "omit" for mobile. */
  credentials?: "include" | "omit";
  fetchImpl?: typeof fetch;
}

export interface OtpRequestResult {
  sent: true;
  expiresInSeconds: number;
  resendInSeconds: number;
  /** Only present when the server runs with SMS_PROVIDER=console (local development). */
  devCode?: string;
}

export interface SessionResult {
  user: PublicUser;
  tokens: AuthTokens;
}

export type AdminLoginResult =
  | { step: "2fa"; challengeToken: string }
  | { step: "2fa_setup"; challengeToken: string; otpauthUrl: string; secret: string }
  /** Only when the server runs with ADMIN_REQUIRE_2FA=false (demos). */
  | ({ step: "done" } & SessionResult);

export function createApiClient(opts: ApiClientOptions) {
  const doFetch = opts.fetchImpl ?? fetch;

  async function request<T>(method: string, path: string, body?: unknown, retry = true): Promise<T> {
    const headers: Record<string, string> = { Accept: "application/json" };
    const isForm = typeof FormData !== "undefined" && body instanceof FormData;
    if (body !== undefined && !isForm) headers["Content-Type"] = "application/json";
    const token = opts.getAccessToken?.();
    if (token) headers.Authorization = `Bearer ${token}`;

    let res: Response;
    try {
      res = await doFetch(`${opts.baseUrl}${path}`, {
        method,
        headers,
        body: body === undefined ? undefined : isForm ? (body as FormData) : JSON.stringify(body),
        credentials: opts.credentials ?? "omit",
      });
    } catch {
      throw new ApiRequestError(0, "network", "Network request failed");
    }

    if (res.status === 401 && retry && opts.onUnauthorized && !path.startsWith("/v1/auth/") && !path.startsWith("/v1/admin/auth/")) {
      const fresh = await tokenForRetry(token, () => opts.getAccessToken?.(), opts.onUnauthorized);
      if (fresh) return request<T>(method, path, body, false);
    }

    if (res.status === 204) return undefined as T;
    const json = (await res.json().catch(() => null)) as unknown;
    if (!res.ok) {
      const err = (json as ApiError | null)?.error;
      // A gateway error with no API error body means a proxy (Vite in dev, the load balancer
      // in production) couldn't reach the API at all — e.g. the server isn't running.
      const fallback = !err && res.status >= 502 && res.status <= 504 ? "server_unreachable" : "unknown";
      throw new ApiRequestError(res.status, err?.code ?? fallback, err?.message ?? res.statusText, err?.retryAfterSeconds, err?.details);
    }
    return json as T;
  }

  return {
    // Generic calls for any endpoint (see apps/server/src/routes/*.routes.ts).
    get: <T>(path: string) => request<T>("GET", path),
    post: <T>(path: string, body?: unknown) => request<T>("POST", path, body ?? {}),
    put: <T>(path: string, body?: unknown) => request<T>("PUT", path, body ?? {}),
    patch: <T>(path: string, body?: unknown) => request<T>("PATCH", path, body ?? {}),
    del: <T = void>(path: string, body?: unknown) => request<T>("DELETE", path, body),
    /**
     * Uploads a photo or PDF; returns the key to send with the next request.
     * Web: pass a File/Blob. React Native: pass { uri, name, type }.
     */
    upload: (file: Blob | { uri: string; name: string; type: string }, purpose: "job_photo" | "document" | "issue" | "proof" | "extra_charge", filename = "upload.jpg") => {
      const form = new FormData();
      form.append("purpose", purpose);
      if (typeof Blob !== "undefined" && file instanceof Blob) form.append("file", file, filename);
      else form.append("file", file as unknown as Blob);
      return request<{ key: string; url: string }>("POST", "/v1/uploads", form);
    },
    baseUrl: opts.baseUrl,

    health: () => request<{ ok: true; db: string; sms: string; payments: string }>("GET", "/health"),

    // Customer + partner (phone + OTP)
    requestOtp: (input: OtpRequest) => request<OtpRequestResult>("POST", "/v1/auth/otp/request", input),
    verifyOtp: (input: OtpVerify) => request<SessionResult>("POST", "/v1/auth/otp/verify", input),
    refresh: (refreshToken?: string) => request<SessionResult>("POST", "/v1/auth/refresh", { refreshToken }),
    logout: (refreshToken?: string) => request<void>("POST", "/v1/auth/logout", { refreshToken }),
    me: () => request<{ user: PublicUser }>("GET", "/v1/me"),
    updateMe: (input: { name?: string; locale?: "en" | "ar" }) => request<{ user: PublicUser }>("PATCH", "/v1/me", input),

    // Admin (email + password + TOTP)
    adminLogin: (input: AdminLogin) => request<AdminLoginResult>("POST", "/v1/admin/auth/login", input),
    adminVerify2fa: (input: Admin2fa) => request<SessionResult>("POST", "/v1/admin/auth/2fa", input),
    adminForgotPassword: (input: AdminForgotPassword) => request<void>("POST", "/v1/admin/auth/forgot-password", input),
    adminResetPassword: (input: AdminResetPassword) => request<void>("POST", "/v1/admin/auth/reset-password", input),
  };
}

export type ApiClient = ReturnType<typeof createApiClient>;
export { connectRealtime, type Realtime } from "./realtime";
export { createSessionRefresher, type RefreshOutcome } from "./session";
