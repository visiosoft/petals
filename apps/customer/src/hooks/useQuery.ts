import { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import { useFocusEffect } from "expo-router";
import { useAuth, useLiveEvent } from "@petals/mobile";

export interface QueryState<T> {
  data: T | undefined;
  error: unknown;
  loading: boolean;
  refreshing: boolean;
  /** Reload; `silent` keeps the current data on screen without a spinner. */
  reload: (silent?: boolean) => Promise<void>;
  /** Pull-to-refresh. */
  refresh: () => void;
  setData: (d: T) => void;
}

/**
 * GET `path` while the screen is focused (and again whenever it comes back into focus
 * or the app returns to the foreground). With `live`, also reloads silently on
 * `booking.updated` and `notification` socket events. `path = null` skips the request.
 */
export function useQuery<T>(path: string | null, opts: { live?: boolean; onLive?: (event: string, payload: unknown) => boolean } = {}): QueryState<T> {
  const { api, status } = useAuth();
  const [data, setData] = useState<T | undefined>(undefined);
  const [error, setError] = useState<unknown>(null);
  const [loading, setLoading] = useState(!!path);
  const [refreshing, setRefreshing] = useState(false);
  const current = useRef(path);
  current.current = path;
  const focused = useRef(false);
  const dataRef = useRef(data);
  dataRef.current = data;

  const reload = useCallback(
    async (silent = false) => {
      const p = current.current;
      if (!p || status !== "signedIn") return;
      if (!silent) setLoading(true);
      try {
        const res = await api.get<T>(p);
        if (current.current === p) {
          setData(res);
          setError(null);
        }
      } catch (e) {
        if (current.current === p) setError(e);
      } finally {
        if (current.current === p) setLoading(false);
      }
    },
    [api, status],
  );

  // Fresh path → clear old data.
  useEffect(() => {
    setData(undefined);
    setError(null);
    setLoading(!!path);
  }, [path]);

  useFocusEffect(
    useCallback(() => {
      focused.current = true;
      void reload(dataRef.current !== undefined);
      return () => {
        focused.current = false;
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [reload, path]),
  );

  useEffect(() => {
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "active" && focused.current) void reload(true);
    });
    return () => sub.remove();
  }, [reload]);

  const onEvent = (event: string) => (payload: unknown) => {
    if (!opts.live || !focused.current) return;
    if (opts.onLive && !opts.onLive(event, payload)) return;
    void reload(true);
  };
  useLiveEvent("booking.updated", onEvent("booking.updated"));
  useLiveEvent("notification", onEvent("notification"));

  const refresh = useCallback(() => {
    setRefreshing(true);
    void reload(true).finally(() => setRefreshing(false));
  }, [reload]);

  return { data, error, loading: loading && data === undefined, refreshing, reload, refresh, setData };
}

/** Runs an async action with busy/error state. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const run = useCallback(async <R,>(fn: () => Promise<R>): Promise<R | undefined> => {
    setBusy(true);
    setError(null);
    try {
      return await fn();
    } catch (e) {
      setError(e);
      return undefined;
    } finally {
      setBusy(false);
    }
  }, []);
  return { busy, error, setError, run };
}
