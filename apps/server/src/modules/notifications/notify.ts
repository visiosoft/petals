import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import type { AppContext } from "../../context";
import { notifications, pushTokens, users } from "../../db/schema";
import { enqueue } from "../../lib/queue";
import { formatUsd } from "@petals/shared";

/** Dates are shown in California time; `{ usd: cents }` is shown as money — both in the person's language. */
export type Vars = Record<string, string | number | Date | { usd: number } | null | undefined>;

export function formatWhen(d: Date, locale: "en" | "es" = "en"): string {
  return new Intl.DateTimeFormat(locale === "es" ? "es-US" : "en-US", {
    timeZone: "America/Los_Angeles",
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(d);
}
type Template = { en: [string, string]; es: [string, string] };

/** Notification texts in English and Spanish: [title, body]. */
const TEMPLATES = {
  booking_confirmed: {
    en: ["Booking confirmed", "{service} on {when}. Total {total}."],
    es: ["Reserva confirmada", "{service} el {when}. Total {total}."],
  },
  payment_needed: {
    en: ["Complete your payment", "Pay {total} to confirm your booking {ref}."],
    es: ["Completa el pago", "Paga {total} para confirmar tu reserva {ref}."],
  },
  hold_expired: {
    en: ["Booking released", "We didn't receive payment for {ref}, so the time slot was released."],
    es: ["Reserva liberada", "No recibimos el pago de {ref}, así que liberamos el horario."],
  },
  partner_assigned: {
    en: ["Your cleaner is booked", "{partner} will clean on {when}."],
    es: ["Tu profesional está asignado", "{partner} limpiará el {when}."],
  },
  partner_on_the_way: {
    en: ["{partner} is on the way", "Arriving in about {eta} min."],
    es: ["{partner} está en camino", "Llega en unos {eta} min."],
  },
  partner_arrived: {
    en: ["{partner} has arrived", "Location verified at your address."],
    es: ["{partner} ha llegado", "Ubicación verificada en tu dirección."],
  },
  partner_late: {
    en: ["{partner} is running {minutes} min late", "New arrival time {eta}. Your hours start when they arrive."],
    es: ["{partner} llega {minutes} min tarde", "Nueva hora de llegada {eta}. Tus horas empiezan cuando llegue."],
  },
  late_credit: {
    en: ["Sorry for the wait", "{amount} credit added to your wallet."],
    es: ["Perdona la espera", "Hemos añadido {amount} de crédito a tu monedero."],
  },
  job_completed: {
    en: ["Your clean is done", "See the before and after photos and rate the job."],
    es: ["Tu limpieza ha terminado", "Mira las fotos de antes y después y valora el servicio."],
  },
  booking_cancelled: {
    en: ["Booking cancelled", "{ref} was cancelled. {refundLine}"],
    es: ["Reserva cancelada", "{ref} se ha cancelado. {refundLine}"],
  },
  booking_rescheduled: {
    en: ["Booking moved", "{ref} is now on {when}."],
    es: ["Reserva cambiada", "{ref} es ahora el {when}."],
  },
  partner_dropped: {
    en: ["Finding you a new cleaner", "{partner} can't make it on {when}. We're assigning another top cleaner."],
    es: ["Buscando otro profesional", "{partner} no puede ir el {when}. Estamos asignando a otro profesional."],
  },
  extra_charge_requested: {
    en: ["Approval needed", "{partner} needs your OK for {item} ({amount})."],
    es: ["Necesitamos tu aprobación", "{partner} necesita tu OK para {item} ({amount})."],
  },
  refund_issued: {
    en: ["Refund on its way", "{amount} back to {destination}."],
    es: ["Reembolso en camino", "{amount} de vuelta a {destination}."],
  },
  wallet_credit: {
    en: ["Wallet credit", "{amount} added to your wallet. {note}"],
    es: ["Crédito en el monedero", "Hemos añadido {amount} a tu monedero. {note}"],
  },
  issue_update: {
    en: ["Update on {ref}", "{message}"],
    es: ["Novedades sobre {ref}", "{message}"],
  },
  referral_reward: {
    en: ["{friend} joined with your code", "{amount} added to your wallet."],
    es: ["{friend} se unió con tu código", "Hemos añadido {amount} a tu monedero."],
  },
  subscription_payment_failed: {
    en: ["Payment failed", "We couldn't charge your card for {when}. Update your payment to keep the visit."],
    es: ["El pago ha fallado", "No pudimos cobrar tu tarjeta para el {when}. Actualiza el pago para mantener la visita."],
  },
  // Partners
  new_offer: {
    en: ["New job offer · {payout}", "{service} · {area} · {when}"],
    es: ["Nueva oferta · {payout}", "{service} · {area} · {when}"],
  },
  job_assigned: {
    en: ["Job assigned", "{service} · {area} · {when}. Payout {payout}."],
    es: ["Trabajo asignado", "{service} · {area} · {when}. Pago {payout}."],
  },
  job_unassigned: {
    en: ["Job removed", "{ref} on {when} is no longer yours."],
    es: ["Trabajo retirado", "{ref} del {when} ya no es tuyo."],
  },
  extra_charge_decided: {
    en: ["Extra charge {decision}", "{item} for {ref}."],
    es: ["Cargo extra {decision}", "{item} para {ref}."],
  },
  application_approved: {
    en: ["You're approved!", "Welcome to Petals. Go online to start getting job offers."],
    es: ["¡Estás aprobado!", "Bienvenido a Petals. Conéctate para recibir ofertas."],
  },
  application_changes: {
    en: ["We need a few changes", "{note}"],
    es: ["Necesitamos algunos cambios", "{note}"],
  },
  application_rejected: {
    en: ["Application not approved", "{note}"],
    es: ["Solicitud no aprobada", "{note}"],
  },
  document_expiring: {
    en: ["{document} expires in {days} days", "Upload the new one so you keep getting jobs."],
    es: ["Tu {document} vence en {days} días", "Sube el documento nuevo para seguir recibiendo trabajos."],
  },
  document_expired: {
    en: ["{document} has expired", "Jobs are paused until you upload a valid one."],
    es: ["Tu {document} ha vencido", "Los trabajos están en pausa hasta que subas uno vigente."],
  },
  payout_sent: {
    en: ["Payout sent · {amount}", "Bank reference {reference}."],
    es: ["Pago enviado · {amount}", "Referencia bancaria {reference}."],
  },
  rating_received: {
    en: ["New rating · {stars}★", "{comment}"],
    es: ["Nueva valoración · {stars}★", "{comment}"],
  },
  tip_received: {
    en: ["You got a tip · {amount}", "From {customer}. 100% is yours."],
    es: ["Has recibido una propina · {amount}", "De {customer}. El 100% es para ti."],
  },
  broadcast: { en: ["{title}", "{message}"], es: ["{title}", "{message}"] },
} satisfies Record<string, Template>;

export type NotificationKind = keyof typeof TEMPLATES;

function fill(text: string, vars: Vars, locale: "en" | "es") {
  return text
    .replace(/\{(\w+)\}/g, (_, k: string) => {
      const v = vars[k];
      if (v instanceof Date) return formatWhen(v, locale);
      if (v && typeof v === "object") return formatUsd(v.usd, locale);
      return v == null ? "" : String(v);
    })
    .replace(/\s+\./g, ".")
    .trim();
}

/**
 * Saves an in-app notification (the app's inbox) and queues a push to all the
 * person's devices. Text is in the person's language.
 */
export async function notify(ctx: AppContext, userId: string, kind: NotificationKind, vars: Vars = {}, data?: Record<string, unknown>) {
  const user = await ctx.db.query.users.findFirst({ where: eq(users.id, userId), columns: { locale: true } });
  const locale = user?.locale ?? "en";
  const [title, body] = TEMPLATES[kind][locale].map((t) => fill(t, vars, locale)) as [string, string];
  const [row] = await ctx.db.insert(notifications).values({ userId, kind, title, body, data: data ?? null, createdAt: ctx.now() }).returning();
  ctx.bus.emit(`user:${userId}`, "notification", row);
  await enqueue(ctx, "push.send", { userId, title, body, data: { kind, ...data } });
  return row!;
}

export async function notifyMany(ctx: AppContext, userIds: string[], kind: NotificationKind, vars: Vars = {}, data?: Record<string, unknown>) {
  for (const id of userIds) await notify(ctx, id, kind, vars, data);
}

export async function sendPushJob(ctx: AppContext, payload: Record<string, unknown>) {
  const { userId, title, body, data } = payload as { userId: string; title: string; body: string; data?: unknown };
  const tokens = await ctx.db.select().from(pushTokens).where(eq(pushTokens.userId, userId));
  if (tokens.length) await ctx.push.send(tokens.map((t) => ({ to: t.token, title, body, data })));
}

export async function listNotifications(ctx: AppContext, userId: string, limit = 50) {
  return ctx.db.select().from(notifications).where(eq(notifications.userId, userId)).orderBy(desc(notifications.createdAt)).limit(limit);
}

export async function markAllRead(ctx: AppContext, userId: string, ids?: string[]) {
  await ctx.db
    .update(notifications)
    .set({ readAt: ctx.now() })
    .where(and(eq(notifications.userId, userId), isNull(notifications.readAt), ...(ids?.length ? [inArray(notifications.id, ids)] : [])));
}

export async function registerPushToken(ctx: AppContext, userId: string, token: string, platform?: string) {
  await ctx.db
    .insert(pushTokens)
    .values({ token, userId, platform })
    .onConflictDoUpdate({ target: pushTokens.token, set: { userId, platform, updatedAt: ctx.now() } });
}
