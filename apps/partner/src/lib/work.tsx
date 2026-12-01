import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AppState } from "react-native";
import * as Location from "expo-location";
import { router } from "expo-router";
import { useAuth, useLiveEvent, useRealtime } from "@petals/mobile";
import { usePartner } from "./partner";
import { ensureLocationPermission, tryPoint } from "./device";
import type { Offer } from "./types";

interface WorkValue {
  online: boolean;
  /** Turns online on/off with the current position. Throws the API error (not_approved, document_expired…). */
  setOnline: (on: boolean) => Promise<void>;
  /** True while the phone is sending its position. */
  sharingLocation: boolean;
  /** The job being travelled to (keeps location on even when offline). */
  setTripBooking: (bookingId: string | null) => void;
  offers: Offer[];
  refreshOffers: () => Promise<void>;
  removeOffer: (id: string) => void;
  /** Bumps when jobs are assigned/removed so lists reload. */
  jobsVersion: number;
  bumpJobs: () => void;
  unreadNotifications: number;
  clearUnread: () => void;
}

const WorkContext = createContext<WorkValue | null>(null);

/** Set by the offer screen so a second offer doesn't open it twice. */
export const offerScreen = { open: false };
function openOfferScreen() {
  if (!offerScreen.open) router.push("/offer");
}
const SEND_EVERY_MS = 5_000;

/**
 * Everything that runs while an approved partner uses the app:
 * online status, foreground location (every ~5 s while online or on a trip),
 * pending job offers (opens the offer screen when one arrives) and job-list refreshes.
 *
 * Background location needs a development build (expo-task-manager + background permission);
 * this sends position only while the app is open.
 */
export function WorkProvider({ children }: { children: ReactNode }) {
  const { api, status } = useAuth();
  const rt = useRealtime();
  const { me } = usePartner();
  const approved = status === "signedIn" && me?.applicationStatus === "approved";

  const [online, setOnlineState] = useState(false);
  const [tripBooking, setTripBooking] = useState<string | null>(null);
  const [sharingLocation, setSharing] = useState(false);
  const [offers, setOffers] = useState<Offer[]>([]);
  const [jobsVersion, setJobsVersion] = useState(0);
  const [unread, setUnread] = useState(0);

  useEffect(() => {
    if (me) setOnlineState(me.online);
  }, [me?.online]); // eslint-disable-line react-hooks/exhaustive-deps

  const setOnline = useCallback(
    async (on: boolean) => {
      const at = on ? await tryPoint() : undefined;
      await api.post<{ online: boolean }>("/v1/partner/online", { online: on, ...(at && { lat: at.lat, lng: at.lng }) });
      setOnlineState(on);
    },
    [api],
  );

  // ── Location: foreground watch, sent through the socket (REST if the socket is down) ──
  const rtRef = useRef(rt);
  rtRef.current = rt;
  const tracking = approved && (online || !!tripBooking);
  useEffect(() => {
    if (!tracking) return;
    let sub: Location.LocationSubscription | null = null;
    let cancelled = false;
    let lastSent = 0;
    void (async () => {
      if (!(await ensureLocationPermission()) || cancelled) return;
      sub = await Location.watchPositionAsync(
        { accuracy: Location.Accuracy.High, timeInterval: SEND_EVERY_MS, distanceInterval: 0 },
        (pos) => {
          const now = Date.now();
          if (now - lastSent < SEND_EVERY_MS - 500) return;
          lastSent = now;
          const p = {
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            accuracyM: pos.coords.accuracy ?? undefined,
            speed: pos.coords.speed != null && pos.coords.speed >= 0 ? pos.coords.speed : undefined,
            heading: pos.coords.heading != null && pos.coords.heading >= 0 ? pos.coords.heading : undefined,
          };
          const socket = rtRef.current;
          if (socket?.socket.connected) socket.sendLocation(p);
          else void api.post("/v1/partner/location", p).catch(() => {});
        },
      );
      if (cancelled) sub.remove();
      else setSharing(true);
    })();
    return () => {
      cancelled = true;
      sub?.remove();
      setSharing(false);
    };
  }, [tracking, api]);

  // ── Offers ──
  const refreshOffers = useCallback(async () => {
    if (!approved) return;
    try {
      const list = await api.get<Offer[]>("/v1/partner/offers");
      const open = list.filter((o) => o.status === "pending" && new Date(o.expiresAt).getTime() > Date.now());
      setOffers(open);
      if (open.length) openOfferScreen();
    } catch {
      // Shown again on the next refresh.
    }
  }, [api, approved]);

  useEffect(() => {
    void refreshOffers();
  }, [refreshOffers]);

  useEffect(() => {
    const s = AppState.addEventListener("change", (st) => {
      if (st === "active") void refreshOffers();
    });
    return () => s.remove();
  }, [refreshOffers]);

  const removeOffer = useCallback((id: string) => setOffers((list) => list.filter((o) => o.id !== id)), []);

  useLiveEvent<Offer>("offer.new", (o) => {
    if (!approved) return;
    setOffers((list) => [o, ...list.filter((x) => x.id !== o.id)]);
    openOfferScreen();
  });
  useLiveEvent<{ offerId: string }>("offer.expired", (p) => removeOffer(p.offerId));
  useLiveEvent<{ offerId: string }>("offer.withdrawn", (p) => removeOffer(p.offerId));
  useLiveEvent("job.assigned", () => setJobsVersion((v) => v + 1));
  useLiveEvent("job.removed", () => setJobsVersion((v) => v + 1));
  useLiveEvent("notification", () => setUnread((n) => n + 1));

  const value = useMemo<WorkValue>(
    () => ({
      online,
      setOnline,
      sharingLocation,
      setTripBooking,
      offers,
      refreshOffers,
      removeOffer,
      jobsVersion,
      bumpJobs: () => setJobsVersion((v) => v + 1),
      unreadNotifications: unread,
      clearUnread: () => setUnread(0),
    }),
    [online, setOnline, sharingLocation, offers, refreshOffers, removeOffer, jobsVersion, unread],
  );
  return <WorkContext.Provider value={value}>{children}</WorkContext.Provider>;
}

export function useWork(): WorkValue {
  const ctx = useContext(WorkContext);
  if (!ctx) throw new Error("useWork must be used inside WorkProvider");
  return ctx;
}
