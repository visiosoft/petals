import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { createApiClient, type SessionResult } from "@petals/api-client";
import type { PublicUser } from "@petals/shared";

/**
 * The access token lives only in memory. The refresh token is an httpOnly
 * cookie the browser sends to /v1/auth/refresh, so JavaScript never sees it.
 * On page load we try a refresh to restore the session.
 */
let accessToken: string | null = null;
let refreshing: Promise<SessionResult | null> | null = null;
let onSession: (s: SessionResult | null) => void = () => {};

/** Current access token (memory only) — used by the realtime socket. */
export function getAccessToken(): string | null {
  return accessToken;
}

function refreshSession(): Promise<SessionResult | null> {
  refreshing ??= api
    .refresh()
    .then((s) => {
      accessToken = s.tokens.accessToken;
      onSession(s);
      return s;
    })
    .catch(() => {
      accessToken = null;
      onSession(null);
      return null;
    })
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
}

export const api = createApiClient({
  baseUrl: import.meta.env.VITE_API_URL ?? "",
  credentials: "include",
  getAccessToken: () => accessToken,
  onUnauthorized: async () => (await refreshSession())?.tokens.accessToken ?? null,
});

type Status = "loading" | "signedOut" | "signedIn";

interface AuthValue {
  status: Status;
  user: PublicUser | null;
  completeSignIn: (s: SessionResult) => void;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>("loading");
  const [user, setUser] = useState<PublicUser | null>(null);

  useEffect(() => {
    onSession = (s) => {
      setUser(s?.user ?? null);
      setStatus(s ? "signedIn" : "signedOut");
    };
    void refreshSession();
    return () => {
      onSession = () => {};
    };
  }, []);

  const completeSignIn = useCallback((s: SessionResult) => {
    accessToken = s.tokens.accessToken;
    setUser(s.user);
    setStatus("signedIn");
  }, []);

  const signOut = useCallback(async () => {
    await api.logout().catch(() => {});
    accessToken = null;
    setUser(null);
    setStatus("signedOut");
  }, []);

  const value = useMemo(() => ({ status, user, completeSignIn, signOut }), [status, user, completeSignIn, signOut]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
