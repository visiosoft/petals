import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Constants from "expo-constants";
import { createApiClient, createSessionRefresher, type ApiClient, type SessionResult } from "@petals/api-client";
import type { AppRole, PublicUser } from "@petals/shared";
import { secureStorage } from "./storage";

/**
 * Where the API is:
 * 1. EXPO_PUBLIC_API_URL from the app's .env, if set;
 * 2. otherwise in development, the computer running `expo start`, port 4000 —
 *    so a phone on the same Wi-Fi reaches your local server without setup.
 */
export function resolveApiUrl(): string {
  const fromEnv = process.env.EXPO_PUBLIC_API_URL;
  if (fromEnv) return fromEnv.replace(/\/$/, "");
  const host = Constants.expoConfig?.hostUri?.split(":")[0];
  return `http://${host ?? "localhost"}:4000`;
}

type Status = "loading" | "signedOut" | "signedIn";

interface AuthValue {
  role: AppRole;
  status: Status;
  user: PublicUser | null;
  api: ApiClient;
  completeSignIn: (s: SessionResult) => Promise<void>;
  setUser: (u: PublicUser) => void;
  signOut: () => Promise<void>;
  /** Current access token (for the live-updates socket). */
  getAccessToken: () => string | null;
}

const AuthContext = createContext<AuthValue | null>(null);

/**
 * Access token in memory; refresh token in SecureStore (Keychain / Keystore).
 * On launch the stored refresh token restores the session.
 */
export function AuthProvider({ role, children }: { role: AppRole; children: ReactNode }) {
  const storageKey = `petals.${role}.refreshToken`;
  const [status, setStatus] = useState<Status>("loading");
  const [user, setUser] = useState<PublicUser | null>(null);
  const accessToken = useRef<string | null>(null);

  const applySession = useCallback(
    async (s: SessionResult) => {
      accessToken.current = s.tokens.accessToken;
      if (s.tokens.refreshToken) await secureStorage.set(storageKey, s.tokens.refreshToken);
      setUser(s.user);
      setStatus("signedIn");
    },
    [storageKey],
  );

  const clear = useCallback(async () => {
    accessToken.current = null;
    await secureStorage.remove(storageKey);
    setUser(null);
    setStatus("signedOut");
  }, [storageKey]);

  const { api, refreshSession } = useMemo(() => {
    const client: ApiClient = createApiClient({
      baseUrl: resolveApiUrl(),
      getAccessToken: () => accessToken.current,
      onUnauthorized: async () => {
        const r = await refresh();
        return r.status === "signedIn" ? r.session.tokens.accessToken : null;
      },
    });
    // Shared by app launch and 401 retries, so the stored token is only spent once.
    const refresh = createSessionRefresher({
      lockName: storageKey,
      readToken: () => secureStorage.get(storageKey),
      exchange: (token) => client.refresh(token),
      save: applySession,
      clear,
    });
    return { api: client, refreshSession: refresh };
  }, [storageKey, applySession, clear]);

  useEffect(() => {
    void refreshSession().then((r) => {
      // Offline or server trouble: show sign-in, but keep the stored token for the next launch.
      if (r.status !== "signedIn") setStatus("signedOut");
    });
  }, [refreshSession]);

  const signOut = useCallback(async () => {
    const stored = await secureStorage.get(storageKey);
    await api.logout(stored ?? undefined).catch(() => {});
    await clear();
  }, [api, storageKey, clear]);

  const getAccessToken = useCallback(() => accessToken.current, []);
  const value = useMemo<AuthValue>(
    () => ({ role, status, user, api, completeSignIn: applySession, setUser, signOut, getAccessToken }),
    [role, status, user, api, applySession, signOut, getAccessToken],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
