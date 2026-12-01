import { useCallback, useEffect, useRef, useState } from "react";
import { adminCan, type AdminPermission, type AdminRole } from "@petals/shared";
import { api, useAuth } from "./auth";
import { useLocale } from "./locale";
import type { AdminCatalog } from "./api/types";

export interface ApiState<T> {
  data: T | null;
  error: string | null;
  /** True only for the first load (or after the path changes). Reloads keep showing the old data. */
  loading: boolean;
  reload: () => Promise<void>;
  setData: (d: T | null) => void;
}

/**
 * GET a path and keep the result. Pass null to skip.
 *   const { data, loading, error, reload } = useApi<Overview>(`/v1/admin/overview?zoneId=${zone}`)
 */
export function useApi<T>(path: string | null): ApiState<T> {
  const { err } = useLocale();
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(!!path);
  const current = useRef(path);
  current.current = path;
  const errRef = useRef(err);
  errRef.current = err;

  const load = useCallback(async () => {
    if (!path) return;
    try {
      const out = await api.get<T>(path);
      if (current.current === path) {
        setData(out);
        setError(null);
      }
    } catch (e) {
      if (current.current === path) setError(errRef.current(e));
    } finally {
      if (current.current === path) setLoading(false);
    }
  }, [path]);

  useEffect(() => {
    if (!path) {
      setLoading(false);
      return;
    }
    setLoading(true);
    void load();
  }, [path, load]);

  return { data, error, loading, reload: load, setData };
}

/**
 * Runs a write (POST/PUT…) with a busy flag and a translated error.
 *   const act = useAction();
 *   await act.run(() => api.post(...), () => reload());
 */
export function useAction() {
  const { err } = useLocale();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = useCallback(
    async <R,>(fn: () => Promise<R>, onDone?: (r: R) => void | Promise<void>): Promise<R | undefined> => {
      setBusy(true);
      setError(null);
      try {
        const r = await fn();
        await onDone?.(r);
        return r;
      } catch (e) {
        setError(err(e));
        return undefined;
      } finally {
        setBusy(false);
      }
    },
    [err],
  );
  return { busy, error, setError, run };
}

/** The signed-in admin's role and a permission check (hide or disable actions with it). */
export function usePermission() {
  const { user } = useAuth();
  const role = (user?.adminRole ?? "ops") as AdminRole;
  const can = useCallback((p: AdminPermission) => adminCan(role, p), [role]);
  return { role, can, isSuper: role === "super_admin", userId: user?.id ?? null };
}

/** Calls fn every `ms` while mounted (and the tab is visible). */
export function useInterval(fn: () => void, ms: number | null) {
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => {
    if (ms == null) return;
    const id = window.setInterval(() => {
      if (document.visibilityState === "visible") ref.current();
    }, ms);
    return () => window.clearInterval(id);
  }, [ms]);
}

// ── Catalog cache (services, add-ons, rules, zones) ──────────────────────────
let catalogCache: AdminCatalog | null = null;
let catalogPromise: Promise<AdminCatalog> | null = null;
const catalogListeners = new Set<(c: AdminCatalog) => void>();

export function refreshCatalog(): Promise<AdminCatalog> {
  catalogPromise = api
    .get<AdminCatalog>("/v1/admin/catalog")
    .then((c) => {
      catalogCache = c;
      catalogListeners.forEach((l) => l(c));
      return c;
    })
    .finally(() => {
      catalogPromise = null;
    });
  return catalogPromise;
}

/** Admin catalog, fetched once and shared by every screen. Call refreshCatalog() after edits. */
export function useCatalog(): { catalog: AdminCatalog | null; error: string | null; refresh: () => Promise<AdminCatalog> } {
  const { err } = useLocale();
  const [catalog, setCatalog] = useState<AdminCatalog | null>(catalogCache);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    catalogListeners.add(setCatalog);
    if (!catalogCache) void (catalogPromise ?? refreshCatalog()).catch((e) => setError(err(e)));
    return () => {
      catalogListeners.delete(setCatalog);
    };
  }, [err]);
  return { catalog, error, refresh: refreshCatalog };
}

/** Builds a query string, skipping empty values. qs({ a: 1, b: "" }) → "?a=1" */
export function qs(params: Record<string, string | number | boolean | null | undefined | string[]>): string {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v == null || v === "" || v === false) continue;
    if (Array.isArray(v)) {
      if (v.length) p.set(k, v.join(","));
    } else p.set(k, String(v));
  }
  const s = p.toString();
  return s ? `?${s}` : "";
}
