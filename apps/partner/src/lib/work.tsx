import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AppState } from "react-native";
import { router } from "expo-router";
import { useAuth, useLiveEvent, useRealtime } from "@petals/mobile";
import { usePartner } from "./partner";
import { tryPoint } from "./device";
import { useT } from "./i18n";
import { startTracking, stopTracking, type Position, type Tracking, type TrackingMode } from "./tracking";
import type { Offer } from "./types";

interface WorkValue {
  online: boolean;
  /** Turns online on/off with the current position. Throws the API error (not_approved, document_expired…). */
  setOnline: (on: boolean) => Promise<void>;
  /** True while the phone is sending its position. */
  sharingLocation: boolean;
  locationMode: TrackingMode;
  /** On duty, but the phone won't give us a position. */
  locationBlocked: boolean;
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
 * online status, location (every ~5 s while online or on a job — see ./tracking),
 * pending job offers (opens the offer screen when one arrives) and job-list refreshes.
 */
export function WorkProvider({ children }: { children: ReactNode }) {
  const { api, status } = useAuth();
  const rt = useRealtime();
  const { me } = usePartner();
  const approved = status === "signedIn" && me?.applicationStatus === "approved";

  const [online, setOnlineState] = useState(false);
  const [tripBooking, setTripBooking] = useState<string | null>(null);
  const [locationMode, setLocationMode] = useState<TrackingMode>("off");
  const sharingLocation = locationMode !== "off";
  const [locationBlocked, setBlocked] = useState(false);
  const [retry, setRetry] = useState(0);
  // They may have just allowed location in Settings: try again when they come back.
  useEffect(() => {
    if (!locationBlocked) return;
    const s = AppState.addEventListener("change", (st) => {
      if (st === "active") setRetry((n) => n + 1);
    });
    return () => s.remove();
  }, [locationBlocked]);
  const { t } = useT();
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

  // ── Location: shared while online or on a job, sent through the socket (REST if the socket is down) ──
  const rtRef = useRef(rt);
  rtRef.current = rt;
  const tRef = useRef(t);
  tRef.current = t;
  // The server knows about jobs in progress even after the app restarts or the cleaner goes offline.
  const [serverOnJob, setServerOnJob] = useState(false);
  useEffect(() => setServerOnJob(!!me?.onJob), [me]);
  useEffect(() => {
    if (!approved) return;
    const check = () => void api.get<{ onJob: boolean }>("/v1/partner/me").then((m) => setServerOnJob(m.onJob), () => {});
    check();
    const timer = setInterval(check, 60_000);
    return () => clearInterval(timer);
  }, [approved, api, jobsVersion, tripBooking]);

  const tracking = approved && (online || !!tripBooking || serverOnJob);
  const offDuty = status === "signedOut" || (!!me && !tracking);
  useEffect(() => {
    // Also ends background updates left running by an earlier launch.
    if (offDuty) void stopTracking();
  }, [offDuty]);
  useEffect(() => {
    if (!tracking) return;
    let current: Tracking | null = null;
    let cancelled = false;
    let lastSent = 0;
    const send = (p: Position) => {
      const now = Date.now();
      if (now - lastSent < SEND_EVERY_MS - 500) return;
      lastSent = now;
      const socket = rtRef.current;
      if (socket?.socket.connected) socket.sendLocation(p);
      else void api.post("/v1/partner/location", p).catch(() => {});
    };
    const say = tRef.current;
    const texts = { askTitle: say("loc.askTitle"), askBody: say("loc.askBody"), allow: say("loc.allow"), later: say("loc.later"), noticeTitle: say("loc.noticeTitle"), noticeBody: say("loc.noticeBody") };
    const starting = startTracking(send, texts).then(
      (started) => {
        current = started;
        if (cancelled) return;
        setLocationMode(started.mode);
        setBlocked(started.mode === "off");
      },
      () => {
        if (!cancelled) setBlocked(true);
      },
    );
    return () => {
      cancelled = true;
      void starting.then(() => current?.stop());
      setLocationMode("off");
      setBlocked(false);
    };
  }, [tracking, api, retry]);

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
      locationMode,
      locationBlocked,
      setTripBooking,
      offers,
      refreshOffers,
      removeOffer,
      jobsVersion,
      bumpJobs: () => setJobsVersion((v) => v + 1),
      unreadNotifications: unread,
      clearUnread: () => setUnread(0),
    }),
    [online, setOnline, sharingLocation, locationMode, locationBlocked, offers, refreshOffers, removeOffer, jobsVersion, unread],
  );
  return <WorkContext.Provider value={value}>{children}</WorkContext.Provider>;
}

export function useWork(): WorkValue {
  const ctx = useContext(WorkContext);
  if (!ctx) throw new Error("useWork must be used inside WorkProvider");
  return ctx;
}
