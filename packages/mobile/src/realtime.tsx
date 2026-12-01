import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { connectRealtime, type Realtime } from "@petals/api-client";
import { useAuth } from "./auth";

const RealtimeContext = createContext<Realtime | null>(null);

/** Opens the live-updates socket while signed in. Put inside AuthProvider. */
export function RealtimeProvider({ children }: { children: ReactNode }) {
  const { status, api, getAccessToken } = useAuth();
  const [rt, setRt] = useState<Realtime | null>(null);
  useEffect(() => {
    if (status !== "signedIn") return;
    const conn = connectRealtime(api.baseUrl, getAccessToken);
    setRt(conn);
    return () => {
      conn.close();
      setRt(null);
    };
  }, [status, api, getAccessToken]);
  return <RealtimeContext.Provider value={rt}>{children}</RealtimeContext.Provider>;
}

export function useRealtime() {
  return useContext(RealtimeContext);
}

/** Runs `fn` whenever `event` arrives. */
export function useLiveEvent<T = unknown>(event: string, fn: (payload: T) => void) {
  const rt = useRealtime();
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => {
    if (!rt) return;
    return rt.on<T>(event, (p) => ref.current(p));
  }, [rt, event]);
}

/** Joins a booking's room (status, chat, live partner location) while mounted. */
export function useBookingRoom(bookingId: string | null | undefined) {
  const rt = useRealtime();
  useEffect(() => {
    if (!rt || !bookingId) return;
    void rt.subscribe(bookingId);
    return () => rt.unsubscribe(bookingId);
  }, [rt, bookingId]);
}
