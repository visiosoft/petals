import { hostname } from "node:os";
import { and, eq, isNull, sql } from "drizzle-orm";
import type { AppContext } from "../context";
import { jobs } from "../db/schema";

/**
 * Background jobs stored in Postgres: offer timeouts, unpaid-hold expiry,
 * 24-hour auto-close, reminders, notifications. No Redis needed. A worker loop
 * claims due jobs with FOR UPDATE SKIP LOCKED, so several servers can share it.
 */
export type JobHandler = (ctx: AppContext, payload: Record<string, unknown>) => Promise<void>;

const handlers = new Map<string, JobHandler>();

export function registerJob(type: string, handler: JobHandler) {
  handlers.set(type, handler);
}

export async function enqueue(
  ctx: AppContext,
  type: string,
  payload: Record<string, unknown> = {},
  opts: { runAt?: Date; dedupeKey?: string; maxAttempts?: number } = {},
) {
  await ctx.db
    .insert(jobs)
    .values({ type, payload, runAt: opts.runAt ?? ctx.now(), dedupeKey: opts.dedupeKey, maxAttempts: opts.maxAttempts ?? 5, createdAt: ctx.now() })
    .onConflictDoNothing();
}

/** Cancels a scheduled job that hasn't run yet (e.g. an offer timeout once accepted). */
export async function cancelJob(ctx: AppContext, dedupeKey: string) {
  await ctx.db
    .update(jobs)
    .set({ doneAt: ctx.now(), lastError: "cancelled" })
    .where(and(eq(jobs.dedupeKey, dedupeKey), isNull(jobs.doneAt)));
}

const WORKER_ID = `${hostname()}:${process.pid}`;

/** Runs every due job once. Returns how many ran. Tests call this directly. */
export async function runDueJobs(ctx: AppContext, limit = 25): Promise<number> {
  const now = ctx.now();
  const staleLock = new Date(now.getTime() - 5 * 60_000);
  const claimed = await ctx.db.execute(sql`
    update jobs set locked_at = ${now}, locked_by = ${WORKER_ID}, attempts = attempts + 1
    where id in (
      select id from jobs
      where done_at is null and run_at <= ${now} and (locked_at is null or locked_at < ${staleLock})
      order by run_at
      limit ${limit}
      for update skip locked
    )
    returning id, type, payload, attempts, max_attempts`);
  const rows = ((claimed as unknown as { rows?: unknown[] }).rows ?? claimed) as {
    id: string;
    type: string;
    payload: Record<string, unknown>;
    attempts: number;
    max_attempts: number;
  }[];

  for (const job of rows) {
    const handler = handlers.get(job.type);
    try {
      if (!handler) throw new Error(`No handler for job type ${job.type}`);
      await handler(ctx, job.payload ?? {});
      await ctx.db.update(jobs).set({ doneAt: ctx.now(), lockedAt: null }).where(eq(jobs.id, job.id));
    } catch (err) {
      const message = (err as Error).message?.slice(0, 500) ?? "error";
      const giveUp = job.attempts >= job.max_attempts;
      const backoffMs = Math.min(60 * 60_000, 2 ** job.attempts * 15_000);
      ctx.logger.error({ err, jobId: job.id, type: job.type, attempts: job.attempts }, giveUp ? "job failed permanently" : "job failed, will retry");
      await ctx.db
        .update(jobs)
        .set({ lastError: message, lockedAt: null, ...(giveUp ? { doneAt: ctx.now() } : { runAt: new Date(ctx.now().getTime() + backoffMs) }) })
        .where(eq(jobs.id, job.id));
    }
  }
  return rows.length;
}

/** Starts the polling loop (every 2 s). Returns a stop function. */
export function startWorker(ctx: AppContext, intervalMs = 2000): () => void {
  let stopped = false;
  let running = false;
  const tick = async () => {
    if (stopped || running) return;
    running = true;
    try {
      while (!stopped && (await runDueJobs(ctx)) > 0) {
        /* drain */
      }
    } catch (err) {
      ctx.logger.error({ err }, "worker tick failed");
    } finally {
      running = false;
    }
  };
  const id = setInterval(() => void tick(), intervalMs);
  void tick();
  return () => {
    stopped = true;
    clearInterval(id);
  };
}
