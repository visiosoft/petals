import { io, type Socket } from "socket.io-client";

/**
 * Live updates from the API (Socket.IO). Events you can listen for:
 *   booking.updated   { id, ref, status, … }         — any booking you can see changed
 *   partner.location  { bookingId, lat, lng, etaMin }  — after subscribe(bookingId), while the partner travels
 *   message           chat message on a booking
 *   notification      a new inbox item
 *   offer.new / offer.expired / offer.withdrawn / job.assigned / job.removed   (partners)
 *   alert / alert.resolved / partner.location / partner.status                (admins)
 */
export interface Realtime {
  socket: Socket;
  on<T = unknown>(event: string, fn: (payload: T) => void): () => void;
  subscribe(bookingId: string): Promise<boolean>;
  unsubscribe(bookingId: string): void;
  sendLocation(p: { lat: number; lng: number; accuracyM?: number; speed?: number; heading?: number }): void;
  close(): void;
}

export function connectRealtime(baseUrl: string, getToken: () => string | null | undefined): Realtime {
  const socket = io(baseUrl || undefined, {
    path: "/socket.io",
    transports: ["websocket"],
    auth: (cb) => cb({ token: getToken() ?? "" }),
    reconnectionDelayMax: 10_000,
  });
  return {
    socket,
    on(event, fn) {
      socket.on(event, fn as (p: unknown) => void);
      return () => socket.off(event, fn as (p: unknown) => void);
    },
    subscribe: (bookingId) =>
      new Promise((resolve) => {
        socket.emit("subscribe", { bookingId }, (r: { ok: boolean }) => resolve(!!r?.ok));
        setTimeout(() => resolve(false), 5000);
      }),
    unsubscribe: (bookingId) => socket.emit("unsubscribe", { bookingId }),
    sendLocation: (p) => socket.emit("location", p),
    close: () => socket.close(),
  };
}
