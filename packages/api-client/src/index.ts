import type {
  Admin2fa,
  AdminLogin,
  ApiError,
  AuthTokens,
  OtpRequest,
  OtpVerify,
  PublicUser,
} from "@petals/shared";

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
  | { step: "2fa_setup"; challengeToken: string; otpauthUrl: string; secret: string };

export function createApiClient(opts: ApiClientOptions) {
  const doFetch = opts.fetchImpl ?? fetch;

  async function request<T>(method: string, path: string, body?: unknown, retry = true): Promise<T> {
    const headers: Record<string, string> = { Accept: "application/json" };
    if (body !== undefined) headers["Content-Type"] = "application/json";
    const token = opts.getAccessToken?.();
    if (token) headers.Authorization = `Bearer ${token}`;

    let res: Response;
    try {
      res = await doFetch(`${opts.baseUrl}${path}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        credentials: opts.credentials ?? "omit",
      });
    } catch {
      throw new ApiRequestError(0, "network", "Network request failed");
    }

    if (res.status === 401 && retry && opts.onUnauthorized && !path.startsWith("/v1/auth/") && !path.startsWith("/v1/admin/auth/")) {
      const fresh = await opts.onUnauthorized();
      if (fresh) return request<T>(method, path, body, false);
    }

    if (res.status === 204) return undefined as T;
    const json = (await res.json().catch(() => null)) as unknown;
    if (!res.ok) {
      const err = (json as ApiError | null)?.error;
      throw new ApiRequestError(res.status, err?.code ?? "unknown", err?.message ?? res.statusText, err?.retryAfterSeconds, err?.details);
    }
    return json as T;
  }

  return {
    health: () => request<{ ok: true; db: string; sms: string }>("GET", "/health"),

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
  };
}

export type ApiClient = ReturnType<typeof createApiClient>;
