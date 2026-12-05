/**
 * Job status model — one list shared by the customer app, partner app,
 * admin web and server. Source: Engineering handoff §2.
 * The server is the only place a status actually changes; apps use this
 * to know which buttons to show.
 */

export const JOB_STATUSES = [
  "requested",
  "confirmed",
  "partner_assigned",
  "on_the_way",
  "arrived",
  "in_progress",
  "completed",
  "closed",
  "cancelled",
  "rescheduled",
  "disputed",
] as const;

export type JobStatus = (typeof JOB_STATUSES)[number];

export type StatusActor = "customer" | "partner" | "admin" | "system";

/** Allowed next statuses and who may move the job there. */
export const STATUS_TRANSITIONS: Record<JobStatus, Partial<Record<JobStatus, readonly StatusActor[]>>> = {
  requested: {
    confirmed: ["system", "admin"], // payment succeeded (Stripe webhook) or admin marks as paid
    cancelled: ["customer", "admin", "system"], // system = unpaid hold expired
  },
  confirmed: {
    partner_assigned: ["system", "admin"],
    rescheduled: ["customer", "admin"],
    cancelled: ["customer", "admin"],
  },
  partner_assigned: {
    confirmed: ["system", "admin"], // the partner dropped out; dispatch looks for someone else
    on_the_way: ["partner"],
    rescheduled: ["customer", "admin"],
    cancelled: ["customer", "partner", "admin"],
  },
  on_the_way: {
    arrived: ["partner"],
    cancelled: ["customer", "admin"],
  },
  arrived: { in_progress: ["partner"] },
  in_progress: { completed: ["partner"] },
  completed: {
    closed: ["customer", "system"], // system = 24 h auto-close
    disputed: ["customer"],
  },
  disputed: { closed: ["admin"] },
  rescheduled: {
    partner_assigned: ["system", "admin"],
    cancelled: ["customer", "admin"],
  },
  closed: {},
  cancelled: {},
};

export function canTransition(from: JobStatus, to: JobStatus, actor: StatusActor): boolean {
  return STATUS_TRANSITIONS[from][to]?.includes(actor) ?? false;
}

export function nextStatuses(from: JobStatus, actor: StatusActor): JobStatus[] {
  return (Object.entries(STATUS_TRANSITIONS[from]) as [JobStatus, readonly StatusActor[]][])
    .filter(([, actors]) => actors.includes(actor))
    .map(([to]) => to);
}

export const TERMINAL_STATUSES: readonly JobStatus[] = ["closed", "cancelled"];

/**
 * Badge colors from the design system. Every badge also shows its text label,
 * from @petals/i18n: t(locale, `status.${status}`).
 */
export const STATUS_BADGE: Record<JobStatus, { bg: string; fg: string }> = {
  requested: { bg: "#F4F6F5", fg: "#2B3836" },
  confirmed: { bg: "#DBEAFE", fg: "#1E40AF" },
  partner_assigned: { bg: "#E0E7FF", fg: "#3730A3" },
  on_the_way: { bg: "#CCFBF1", fg: "#115E59" },
  arrived: { bg: "#99F6E4", fg: "#134E4A" },
  in_progress: { bg: "#FEF3C7", fg: "#92400E" },
  completed: { bg: "#DCFCE7", fg: "#166534" },
  closed: { bg: "#ECEFEE", fg: "#14201F" },
  cancelled: { bg: "#FEE2E2", fg: "#991B1B" },
  rescheduled: { bg: "#F3E8FF", fg: "#6B21A8" },
  disputed: { bg: "#FFEDD5", fg: "#9A3412" },
};

/** How long before the start time a cleaner may start the trip. */
export const START_TRIP_WINDOW_MIN = 180;
