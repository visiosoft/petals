import { useMemo, useState } from "react";
import { Link } from "react-router";
import type { Alert, LiveBoard, LiveColumn, LiveRow } from "../api/types";
import { api } from "../auth";
import { Field, TextArea } from "../components/Field";
import { Icon } from "../components/Icon";
import { MapView, type MapPoint } from "../components/MapView";
import { Modal } from "../components/Modal";
import { ServiceSelect, ZoneSelect, useNames } from "../components/pickers";
import { Badge, Card, ErrorText, Loading, PageHeader } from "../components/ui";
import { localToday, useFmt } from "../format";
import { qs, useAction, useApi, useInterval } from "../hooks";
import { useLocale } from "../locale";
import { useRealtime } from "../realtime";
import { useT, type StringKey } from "../strings";
import { AlertRow } from "./ops/alerts";
import { CleanerList, PRESENCE_COLOR } from "./ops/cleaners";

const COLUMNS: LiveColumn[] = ["unassigned", "partner_assigned", "on_the_way", "arrived", "in_progress", "completed"];
const COLUMN_STATUSES: Record<LiveColumn, string> = {
  unassigned: "confirmed,rescheduled",
  partner_assigned: "partner_assigned",
  on_the_way: "on_the_way",
  arrived: "arrived",
  in_progress: "in_progress",
  completed: "completed,closed,disputed",
};
const PER_COLUMN = 20;

const COLOR = {
  onSchedule: "#0F766E",
  late: "#B91C1C",
  unassigned: "#B45309",
};

function isLate(r: LiveRow) {
  return (r.lateMinutes ?? 0) > 0 && ["partner_assigned", "on_the_way"].includes(r.status);
}

function JobCard({ r, column }: { r: LiveRow; column: LiveColumn }) {
  const tr = useT();
  const fmt = useFmt();
  const names = useNames();
  const late = isLate(r);
  const length = tr("c.hours", { n: r.durationMin / 60 });
  return (
    <Link to={`/bookings/${r.id}`} className={`kcard${late ? " late" : column === "unassigned" ? " unassigned" : ""}`}>
      <b>
        #{r.ref} · {names.serviceEn(r.serviceEn)} {length}
      </b>
      <span className="muted">
        {[r.area, fmt.time(r.startAt), r.partners.map((p) => p.name).join(", ")].filter(Boolean).join(" · ")}
      </span>
      {r.cleaners > 1 && <span className="muted">{tr("live.cleaners", { n: r.cleaners })}</span>}
      {r.customer && column === "unassigned" && <span className="muted">{r.customer}</span>}
      {late && (
        <span>
          <Badge tone="bad">{tr("live.lateBadge", { n: r.lateMinutes ?? 0 })}</Badge>
        </span>
      )}
    </Link>
  );
}

export function LiveOpsPage() {
  const tr = useT();
  const { t } = useLocale();
  const fmt = useFmt();
  const names = useNames();
  const [zoneId, setZoneId] = useState("");
  const [serviceId, setServiceId] = useState("");
  const { data, error, loading, reload } = useApi<LiveBoard>(`/v1/admin/live${qs({ zoneId })}`);
  const [positions, setPositions] = useState<Record<string, { lat: number; lng: number }>>({});
  const [sos, setSos] = useState<Alert | null>(null);
  const [note, setNote] = useState("");
  const act = useAction();
  const [trailOf, setTrailOf] = useState<string | null>(null);
  const trail = useApi<{ lat: number; lng: number }[]>(trailOf ? `/v1/admin/partners/${trailOf}/trail` : null);

  useInterval(() => void reload(), 15_000);
  useRealtime({
    "booking.updated": () => void reload(),
    alert: () => void reload(),
    "alert.resolved": () => void reload(),
    "partner.status": () => void reload(),
    "partner.location": (p) => {
      const loc = p as { partnerId?: string; lat?: number; lng?: number };
      if (loc.partnerId && typeof loc.lat === "number" && typeof loc.lng === "number") {
        setPositions((prev) => ({ ...prev, [loc.partnerId!]: { lat: loc.lat!, lng: loc.lng! } }));
      }
    },
  });

  const serviceEn = serviceId ? names.catalog?.services.find((s) => s.id === serviceId)?.nameEn : null;
  const columns = useMemo(() => {
    const out = {} as Record<LiveColumn, LiveRow[]>;
    for (const c of COLUMNS) out[c] = (data?.columns[c] ?? []).filter((r) => !serviceEn || r.serviceEn === serviceEn);
    return out;
  }, [data, serviceEn]);

  const points: MapPoint[] = useMemo(() => {
    if (!data) return [];
    const jobs: MapPoint[] = COLUMNS.filter((c) => c !== "completed")
      .flatMap((c) => columns[c].map((r) => ({ r, c })))
      .map(({ r, c }) => ({
        id: `job-${r.id}`,
        lat: r.lat,
        lng: r.lng,
        radius: 7,
        color: c === "unassigned" ? COLOR.unassigned : isLate(r) ? COLOR.late : COLOR.onSchedule,
        label: `#${r.ref} · ${names.serviceEn(r.serviceEn)} · ${fmt.time(r.startAt)} · ${t(`status.${r.status}`)}`,
      }));
    const partners: MapPoint[] = data.partners
      .map((p) => ({ p, pos: positions[p.id] ?? (p.lat != null && p.lng != null ? { lat: p.lat, lng: p.lng } : null) }))
      .filter((x): x is { p: (typeof data.partners)[number]; pos: { lat: number; lng: number } } => !!x.pos)
      .map(({ p, pos }) => ({ id: `p-${p.id}`, lat: pos.lat, lng: pos.lng, radius: p.id === trailOf ? 12 : 9, color: PRESENCE_COLOR[p.state], label: `${p.name} · ${tr(`live.state.${p.state}` as StringKey)}`, onClick: () => setTrailOf(p.id) }));
    return [...jobs, ...partners];
  }, [data, columns, positions, names, fmt, t, tr, trailOf]);

  const alerts = data?.alerts ?? [];
  const sosAlerts = alerts.filter((a) => a.type === "sos");
  const otherAlerts = alerts.filter((a) => a.type !== "sos");
  const today = localToday();

  async function resolveSos() {
    const id = sos?.meta?.sosId;
    if (!id) return;
    await act.run(
      () => api.post(`/v1/admin/sos/${id}/resolve`, note.trim() ? { note: note.trim() } : {}),
      async () => {
        setSos(null);
        setNote("");
        await reload();
      },
    );
  }

  const alertAction = (a: Alert) => {
    if (a.type === "unassigned" && a.bookingId)
      return (
        <Link className="btn secondary xs" to={`/bookings/${a.bookingId}`}>
          {tr("live.assign")}
        </Link>
      );
    if (a.bookingId)
      return (
        <Link className="btn ghost xs" to={`/bookings/${a.bookingId}`}>
          {tr("live.open")}
        </Link>
      );
    return undefined;
  };

  return (
    <div className="page">
      <PageHeader
        title={tr("live.title")}
        subtitle={`${tr("live.subtitle")}${data ? ` · ${tr("c.lastUpdated", { time: fmt.time(data.at) })}` : ""}`}
        actions={
          <div className="toolbar">
            <ZoneSelect value={zoneId} onChange={setZoneId} />
            <ServiceSelect value={serviceId} onChange={setServiceId} />
          </div>
        }
      />
      <ErrorText error={error} onRetry={() => void reload()} />
      {loading && !data ? (
        <Loading />
      ) : data ? (
        <>
          <section className="split">
            <Card
              title={tr("live.partnersOnline", { n: data.partners.length })}
              actions={
                <div className="row wrap gap8">
                  {data.zones
                    .filter((z) => z.online > 0)
                    .map((z) => (
                      <Badge key={z.id} tone="brand">
                        {tr("live.zoneOnline", { zone: names.zone(z.id) === "—" ? z.nameEn : names.zone(z.id), n: z.online })}
                      </Badge>
                    ))}
                </div>
              }
            >
              <MapView points={points} height={420} line={trailOf ? trail.data?.map((p) => [p.lat, p.lng] as [number, number]) : undefined} />
              <div className="legend">
                <span><i style={{ background: COLOR.onSchedule }} />{tr("live.legendOnSchedule")}</span>
                <span><i style={{ background: COLOR.late }} />{tr("live.legendLate")}</span>
                <span><i style={{ background: COLOR.unassigned }} />{tr("live.legendUnassigned")}</span>
                {(["on_site", "travelling", "away", "no_signal", "available"] as const).map((s) => (
                  <span key={s}><i style={{ background: PRESENCE_COLOR[s], borderRadius: "50%" }} />{tr(`live.state.${s}`)}</span>
                ))}
              </div>
            </Card>

            <Card title={tr("live.alerts", { n: alerts.length })}>
              <div className="list">
                <div className={`list-item alert-row sev-${sosAlerts.length ? "high" : "low"}`}>
                  <span className="alert-ico" aria-hidden><Icon name="alert-triangle" size={16} /></span>
                  <div className="grow">
                    <div className="strong">{tr("alert.sos")}</div>
                    {!sosAlerts.length && <div className="small muted">{tr("live.noSos")}</div>}
                  </div>
                </div>
                {sosAlerts.map((a, i) => (
                  <AlertRow
                    key={a.meta?.sosId ?? i}
                    alert={a}
                    action={
                      <button className="btn danger xs" onClick={() => setSos(a)}>
                        {tr("live.resolve")}
                      </button>
                    }
                  />
                ))}
                {otherAlerts.map((a, i) => (
                  <AlertRow key={`${a.type}-${a.bookingId ?? i}`} alert={a} action={alertAction(a)} />
                ))}
                {!otherAlerts.length && <p className="muted small">{tr("live.noAlerts")}</p>}
              </div>
            </Card>
          </section>

          <CleanerList cleaners={data.partners} trailOf={trailOf} onTrail={setTrailOf} />

          <Card title={tr("live.byStatus")}>
            <div className="kanban">
              {COLUMNS.map((c) => {
                const rows = columns[c];
                return (
                  <div key={c} className="kcol">
                    <div className="kcol-head">
                      <span>{c === "unassigned" ? tr("live.col.unassigned") : t(`status.${c}`)}</span>
                      <Badge tone={c === "unassigned" && rows.length ? "warn" : "neutral"}>{rows.length}</Badge>
                    </div>
                    {rows.slice(0, PER_COLUMN).map((r) => (
                      <JobCard key={r.id} r={r} column={c} />
                    ))}
                    {rows.length > PER_COLUMN && (
                      <Link className="small strong" to={`/bookings${qs({ status: COLUMN_STATUSES[c], from: today, to: today, zoneIds: zoneId })}`}>
                        {tr("live.more", { n: rows.length - PER_COLUMN })}
                      </Link>
                    )}
                    {!rows.length && <span className="small muted">{tr("live.empty")}</span>}
                  </div>
                );
              })}
            </div>
          </Card>
        </>
      ) : null}

      <Modal open={!!sos} title={tr("live.resolveSos")} onClose={() => setSos(null)} onSubmit={resolveSos} submitLabel={tr("live.resolve")} busy={act.busy} error={act.error}>
        {sos && <p className="muted">{sos.message}</p>}
        <Field label={tr("live.resolveNote")}>
          <TextArea value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} />
        </Field>
      </Modal>
    </div>
  );
}
