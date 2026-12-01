import { useCallback } from "react";
import type { Service, Zone } from "../api/types";
import { useCatalog } from "../hooks";
import { useLocale } from "../locale";
import { useT } from "../strings";
import { Select } from "./Field";

/** Localised names for catalog items. */
export function useNames() {
  const { locale } = useLocale();
  const { catalog } = useCatalog();
  const name = useCallback((x: { nameEn: string; nameEs: string } | null | undefined) => (x ? (locale === "es" ? x.nameEs : x.nameEn) : "—"), [locale]);
  const zone = useCallback((id: string | null | undefined) => (id ? name(catalog?.zones.find((z) => z.id === id)) : "—"), [catalog, name]);
  const service = useCallback((id: string | null | undefined) => (id ? name(catalog?.services.find((s) => s.id === id)) : "—"), [catalog, name]);
  /** Service by its English name (dashboards return serviceEn). */
  const serviceEn = useCallback((en: string) => {
    const s = catalog?.services.find((x) => x.nameEn === en);
    return s ? name(s) : en;
  }, [catalog, name]);
  return { name, zone, service, serviceEn, catalog };
}

export function ZoneSelect({ value, onChange, allLabel, zones }: { value: string; onChange: (id: string) => void; allLabel?: string; zones?: Zone[] }) {
  const tr = useT();
  const { name, catalog } = useNames();
  const list = zones ?? catalog?.zones ?? [];
  return <Select value={value} onChange={(e) => onChange(e.target.value)} placeholder={allLabel ?? tr("c.allZones")} options={list.map((z) => ({ value: z.id, label: name(z) }))} aria-label={tr("c.zone")} />;
}

export function ServiceSelect({ value, onChange, allLabel, services }: { value: string; onChange: (id: string) => void; allLabel?: string; services?: Service[] }) {
  const tr = useT();
  const { name, catalog } = useNames();
  const list = services ?? catalog?.services ?? [];
  return <Select value={value} onChange={(e) => onChange(e.target.value)} placeholder={allLabel ?? tr("c.allServices")} options={list.map((s) => ({ value: s.id, label: name(s) }))} aria-label={tr("c.service")} />;
}
