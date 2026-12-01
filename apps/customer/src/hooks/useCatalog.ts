import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@petals/mobile";
import type { Catalog, Service } from "../lib/types";

let cache: { at: number; data: Catalog } | null = null;
let inflight: Promise<Catalog> | null = null;
const MAX_AGE_MS = 5 * 60_000;

/** Services, add-ons, plans and the cancellation policy. Cached for 5 minutes across screens. */
export function useCatalog() {
  const { api } = useAuth();
  const [data, setData] = useState<Catalog | undefined>(cache?.data);
  const [error, setError] = useState<unknown>(null);

  const load = useCallback(
    async (force = false) => {
      if (!force && cache && Date.now() - cache.at < MAX_AGE_MS) {
        setData(cache.data);
        return;
      }
      setError(null);
      try {
        inflight ??= api.get<Catalog>("/v1/catalog").finally(() => (inflight = null));
        const c = await inflight;
        cache = { at: Date.now(), data: c };
        setData(c);
      } catch (e) {
        setError(e);
      }
    },
    [api],
  );

  useEffect(() => {
    void load();
  }, [load]);

  const service = useCallback((id: string | null | undefined): Service | undefined => data?.services.find((s) => s.id === id), [data]);
  return { catalog: data, error, reload: () => load(true), service };
}
