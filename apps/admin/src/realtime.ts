import { useEffect, useRef } from "react";
import { connectRealtime, type Realtime } from "@petals/api-client";
import { api, getAccessToken } from "./auth";

/**
 * One shared Socket.IO connection for the admin web. Admins receive
 * booking.updated, alert, alert.resolved, partner.location and partner.status.
 */
let rt: Realtime | null = null;

function realtime(): Realtime {
  rt ??= connectRealtime(api.baseUrl, getAccessToken);
  return rt;
}

export function closeRealtime() {
  rt?.close();
  rt = null;
}

/**
 * Subscribes to socket events while the component is mounted.
 *   useRealtime({ "booking.updated": () => reload() })
 */
export function useRealtime(handlers: Record<string, (payload: unknown) => void>) {
  const ref = useRef(handlers);
  ref.current = handlers;
  const events = Object.keys(handlers).sort().join(",");
  useEffect(() => {
    const r = realtime();
    const offs = events
      .split(",")
      .filter(Boolean)
      .map((ev) => r.on(ev, (p) => ref.current[ev]?.(p)));
    return () => offs.forEach((off) => off());
  }, [events]);
}
