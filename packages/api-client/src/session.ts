import type { SessionResult } from "./index";

export type RefreshOutcome =
  | { status: "signedIn"; session: SessionResult }
  /** No stored token, or the server rejected it (it has been cleared). */
  | { status: "signedOut" }
  /** The server couldn't answer (offline, 5xx, rate limit). The stored token is kept. */
  | { status: "failed"; error: unknown };

export interface SessionRefresherOptions {
  /** Lock name shared by every tab that uses the same stored token. */
  lockName: string;
  readToken: () => Promise<string | null>;
  exchange: (refreshToken: string) => Promise<SessionResult>;
  /** Must store the new refresh token before resolving. */
  save: (session: SessionResult) => Promise<void>;
  clear: () => Promise<void>;
}

interface LockManagerLike {
  request<T>(name: string, run: () => Promise<T>): Promise<T>;
}

/** Web Locks (browsers only) make tabs take turns; elsewhere there is only one copy of the app. */
function exclusively<T>(name: string, run: () => Promise<T>): Promise<T> {
  const locks = (globalThis as { navigator?: { locks?: LockManagerLike } }).navigator?.locks;
  return locks ? locks.request(name, run) : run();
}

/**
 * The access token to retry a 401 with. If a new one arrived while the request was
 * on its way, use it rather than spending another refresh token.
 */
export async function tokenForRetry(
  sentWith: string | null | undefined,
  current: () => string | null | undefined,
  refresh: () => Promise<string | null>,
): Promise<string | null> {
  const now = current();
  return now && now !== sentWith ? now : refresh();
}

/**
 * Refresh tokens work once: apart from a short retry after a lost response, the
 * server treats a second use as theft and ends the whole sign-in. So every refresh (app launch and 401 retries) must go through one
 * of these, which never sends the same stored token twice at the same time.
 */
export function createSessionRefresher(opts: SessionRefresherOptions): () => Promise<RefreshOutcome> {
  let inFlight: Promise<RefreshOutcome> | null = null;

  const run = async (): Promise<RefreshOutcome> => {
    // Read inside the lock: another tab may have just replaced the token.
    const token = await opts.readToken();
    if (!token) return { status: "signedOut" };
    try {
      const session = await opts.exchange(token);
      await opts.save(session);
      return { status: "signedIn", session };
    } catch (error) {
      const status = (error as { status?: number }).status;
      if (status !== 401 && status !== 403) return { status: "failed", error };
      await opts.clear();
      return { status: "signedOut" };
    }
  };

  return () => {
    inFlight ??= exclusively(opts.lockName, run).finally(() => {
      inFlight = null;
    });
    return inFlight;
  };
}
