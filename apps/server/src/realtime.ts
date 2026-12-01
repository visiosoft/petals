import type { Server as HttpServer } from "node:http";
import { Server } from "socket.io";
import { and, eq } from "drizzle-orm";
import type { AppContext } from "./context";
import { bookings, jobAssignments } from "./db/schema";
import type { FanoutBus } from "./lib/bus";
import { verifyAccessToken } from "./modules/auth/session.service";
import { ingestLocation } from "./modules/jobs/job.service";

/**
 * Socket.IO for live updates (ARCHITECTURE.md §6).
 * - Connect with `auth: { token: <access token> }`.
 * - Everyone joins `user:<id>`; admins also join `admin`.
 * - `subscribe` to a booking to get its status, chat and live partner location
 *   (only if it's yours, you're assigned to it, or you're an admin).
 * - Partners may send `location` instead of POSTing it.
 * For several servers, add the Socket.IO Redis adapter.
 */
export function attachRealtime(ctx: AppContext, server: HttpServer, bus: FanoutBus) {
  const io = new Server(server, {
    cors: { origin: ctx.config.corsOrigins, credentials: true },
    path: "/socket.io",
  });

  io.use(async (socket, next) => {
    try {
      const token = (socket.handshake.auth as { token?: string })?.token;
      if (!token) return next(new Error("unauthorized"));
      socket.data.claims = await verifyAccessToken(ctx, token);
      next();
    } catch {
      next(new Error("unauthorized"));
    }
  });

  io.on("connection", (socket) => {
    const claims = socket.data.claims as { sub: string; role: "customer" | "partner" | "admin" };
    void socket.join(`user:${claims.sub}`);
    if (claims.role === "admin") void socket.join("admin");

    socket.on("subscribe", async (msg: { bookingId?: string }, ack?: (r: { ok: boolean }) => void) => {
      const id = msg?.bookingId;
      if (!id) return ack?.({ ok: false });
      let allowed = claims.role === "admin";
      if (!allowed && claims.role === "customer") {
        allowed = !!(await ctx.db.query.bookings.findFirst({ where: and(eq(bookings.id, id), eq(bookings.customerId, claims.sub)), columns: { id: true } }));
      }
      if (!allowed && claims.role === "partner") {
        allowed = !!(await ctx.db.query.jobAssignments.findFirst({ where: and(eq(jobAssignments.bookingId, id), eq(jobAssignments.partnerId, claims.sub), eq(jobAssignments.active, true)) }));
      }
      if (allowed) void socket.join(`booking:${id}`);
      ack?.({ ok: allowed });
    });

    socket.on("unsubscribe", (msg: { bookingId?: string }) => {
      if (msg?.bookingId) void socket.leave(`booking:${msg.bookingId}`);
    });

    socket.on("location", async (p: { lat: number; lng: number; accuracyM?: number; speed?: number; heading?: number }) => {
      if (claims.role !== "partner" || typeof p?.lat !== "number" || typeof p?.lng !== "number") return;
      await ingestLocation(ctx, claims.sub, p).catch((err) => ctx.logger.warn({ err }, "location ingest failed"));
    });
  });

  bus.subscribe((room, event, payload) => io.to(room).emit(event, payload));
  return io;
}
