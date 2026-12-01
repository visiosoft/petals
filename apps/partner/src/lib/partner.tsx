import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { router } from "expo-router";
import { useAuth, useLiveEvent } from "@petals/mobile";
import type { PartnerMe } from "./types";
import { registerPush } from "./push";

interface PartnerValue {
  me: PartnerMe | null;
  loading: boolean;
  error: unknown;
  refresh: () => Promise<PartnerMe | null>;
  setMe: (m: PartnerMe) => void;
}

const PartnerContext = createContext<PartnerValue | null>(null);

/** Loads GET /v1/partner/me while signed in (application status, documents, stats…). */
export function PartnerProvider({ children }: { children: ReactNode }) {
  const { status, api } = useAuth();
  const [me, setMe] = useState<PartnerMe | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const m = await api.get<PartnerMe>("/v1/partner/me");
      setMe(m);
      setError(null);
      return m;
    } catch (e) {
      setError(e);
      return null;
    } finally {
      setLoading(false);
    }
  }, [api]);

  // Signed out from anywhere (or the session expired): back to the sign-in screen.
  const prevStatus = useRef(status);
  useEffect(() => {
    if (prevStatus.current === "signedIn" && status === "signedOut") router.replace("/");
    prevStatus.current = status;
  }, [status]);

  useEffect(() => {
    if (status === "signedIn") void refresh();
    else {
      setMe(null);
      setError(null);
    }
  }, [status, refresh]);

  // Push registration once signed in (approval news, offers, reminders).
  useEffect(() => {
    if (status !== "signedIn") return;
    let cleanup: (() => void) | undefined;
    let cancelled = false;
    void registerPush(api, (bookingId) => router.push(`/job/${bookingId}`)).then((c) => {
      if (cancelled) c();
      else cleanup = c;
    });
    return () => {
      cancelled = true;
      cleanup?.();
    };
  }, [status, api]);

  // Admin reviewed the application, documents changed, etc.
  useLiveEvent("partner.updated", () => void refresh());

  const value = useMemo(() => ({ me, loading, error, refresh, setMe }), [me, loading, error, refresh]);
  return <PartnerContext.Provider value={value}>{children}</PartnerContext.Provider>;
}

export function usePartner(): PartnerValue {
  const ctx = useContext(PartnerContext);
  if (!ctx) throw new Error("usePartner must be used inside PartnerProvider");
  return ctx;
}
