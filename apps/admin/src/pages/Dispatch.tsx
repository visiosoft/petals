import { Icon } from "../components/Icon";
import { useEffect, useState } from "react";
import { Link } from "react-router";
import type { BookingDetail, BookingList, BookingListRow, Candidate, SettingsMap } from "../api/types";
import { api } from "../auth";
import { Checkbox, Field, FormGrid, TextInput } from "../components/Field";
import { Table, type Column } from "../components/Table";
import { useNames } from "../components/pickers";
import { Badge, Card, Empty, ErrorText, Loading, Notice, PageHeader, StatusBadge } from "../components/ui";
import { addDays, kmToMilesInput, localToday, milesInputToKm, useFmt } from "../format";
import { qs, useAction, useApi, usePermission } from "../hooks";
import { useRealtime } from "../realtime";
import { useT, type StringKey } from "../strings";

type Rules = SettingsMap["dispatch"];
type Weight = keyof Rules["weights"];
const WEIGHTS: [Weight, StringKey][] = [
  ["distance", "disp.wDistance"],
  ["rating", "disp.wRating"],
  ["availability", "disp.wAvailability"],
  ["favourite", "disp.wFavourite"],
];

function RulesCard() {
  const tr = useT();
  const { role } = usePermission();
  const canEdit = role === "ops" || role === "super_admin";
  const { data, error, loading, reload } = useApi<SettingsMap>("/v1/admin/settings");
  const [rules, setRules] = useState<Rules | null>(null);
  // Edited in miles; the setting is stored in km.
  const [maxMiles, setMaxMiles] = useState("");
  const [saved, setSaved] = useState(false);
  const act = useAction();

  useEffect(() => {
    if (!data) return;
    setRules(data.dispatch);
    setMaxMiles(kmToMilesInput(data.dispatch.maxKm));
  }, [data]);

  const num = (k: Exclude<keyof Rules, "weights" | "autoAssign" | "maxKm">) => (
    <TextInput
      inputMode="numeric"
      disabled={!canEdit}
      value={rules ? String(rules[k]) : ""}
      onChange={(e) => {
        setSaved(false);
        setRules((r) => (r ? { ...r, [k]: Number(e.target.value.replace(/[^\d.]/g, "")) || 0 } : r));
      }}
    />
  );

  async function save() {
    if (!rules) return;
    await act.run(() => api.put<Rules>("/v1/admin/settings/dispatch", { ...rules, maxKm: milesInputToKm(maxMiles, rules.maxKm) }), (r) => {
      setRules(r);
      setMaxMiles(kmToMilesInput(r.maxKm));
      setSaved(true);
    });
  }

  const total = rules ? Object.values(rules.weights).reduce((s, n) => s + n, 0) : 0;

  return (
    <Card title={tr("disp.rules")}>
      <ErrorText error={error} onRetry={() => void reload()} />
      {loading || !rules ? (
        <Loading />
      ) : (
        <form
          className="stack gap12"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          {!canEdit && <Notice tone="info">{tr("disp.rulesReadOnly")}</Notice>}
          <Checkbox
            label={tr("disp.autoAssign")}
            checked={rules.autoAssign}
            disabled={!canEdit}
            onChange={(v) => {
              setSaved(false);
              setRules({ ...rules, autoAssign: v });
            }}
          />
          <FormGrid cols={2}>
            <Field label={tr("disp.offerTimeout")}>{num("offerTimeoutSeconds")}</Field>
            <Field label={tr("disp.maxDistance")}>
              <TextInput
                inputMode="decimal"
                disabled={!canEdit}
                value={maxMiles}
                onChange={(e) => {
                  setSaved(false);
                  setMaxMiles(e.target.value.replace(/[^\d.]/g, ""));
                }}
              />
            </Field>
            <Field label={tr("disp.assignHours")}>{num("assignHoursBefore")}</Field>
            <Field label={tr("disp.maxOffers")}>{num("maxOffers")}</Field>
          </FormGrid>
          <p className="section-title">{tr("disp.weights")}</p>
          <FormGrid cols={2}>
            {WEIGHTS.map(([k, label]) => (
              <Field key={k} label={tr(label)}>
                <TextInput
                  inputMode="numeric"
                  disabled={!canEdit}
                  value={String(rules.weights[k])}
                  onChange={(e) => {
                    setSaved(false);
                    setRules({ ...rules, weights: { ...rules.weights, [k]: Number(e.target.value.replace(/[^\d.]/g, "")) || 0 } });
                  }}
                />
              </Field>
            ))}
          </FormGrid>
          <span className="hint">
            {tr("disp.weightsTotal", { n: total })} · {tr("disp.weightsHint")}
          </span>
          <Notice tone="neutral">{tr("disp.unassignedNote", { n: rules.maxOffers })}</Notice>
          <ErrorText error={act.error} />
          {canEdit && (
            <div className="row gap8">
              <button className="btn primary small" disabled={act.busy}>
                {act.busy ? tr("c.saving") : tr("disp.saveRules")}
              </button>
              {saved && <Badge tone="ok">{tr("c.saved")}</Badge>}
            </div>
          )}
        </form>
      )}
    </Card>
  );
}

function startsIn(iso: string, tr: ReturnType<typeof useT>): string {
  const min = Math.round((new Date(iso).getTime() - Date.now()) / 60_000);
  if (min <= 0) return tr("disp.started");
  const h = Math.floor(min / 60);
  return tr("disp.startsIn", { t: h ? `${h} h ${min % 60} min` : `${min} min` });
}

function Suggestions({ bookingId, onChanged }: { bookingId: string; onChanged: () => void }) {
  const tr = useT();
  const fmt = useFmt();
  const names = useNames();
  const { can } = usePermission();
  const canAssign = can("dispatch.assign");
  const booking = useApi<BookingDetail>(`/v1/admin/bookings/${bookingId}`);
  const cands = useApi<Candidate[]>(`/v1/admin/bookings/${bookingId}/candidates`);
  const act = useAction();
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => setMsg(null), [bookingId]);

  async function refresh() {
    await Promise.all([booking.reload(), cands.reload()]);
    onChanged();
  }

  async function assign(c: Candidate) {
    setMsg(null);
    await act.run(() => api.post(`/v1/admin/bookings/${bookingId}/assign`, { partnerId: c.partnerId }), async () => {
      setMsg(tr("disp.assigned", { name: c.name ?? "" }));
      await refresh();
    });
  }

  async function broadcast() {
    setMsg(null);
    await act.run(() => api.post<{ offered: number }>(`/v1/admin/bookings/${bookingId}/broadcast`), async (r) => {
      setMsg(tr("disp.broadcasted", { n: r.offered }));
      await refresh();
    });
  }

  const b = booking.data;
  const columns: Column<Candidate>[] = [
    { key: "rank", header: tr("disp.rank"), render: (c, i) => (c.declined ? "—" : i + 1) },
    {
      key: "name",
      header: tr("c.partner"),
      render: (c) => (
        <div>
          <Link to={`/partners/${c.partnerId}`} className="strong">
            {c.name ?? "—"}
          </Link>
          <div className="small muted">
            {tr(`tier.${c.tier}` as StringKey)} · {tr("disp.jobs", { n: c.jobsDone })}
          </div>
        </div>
      ),
    },
    { key: "score", header: tr("disp.score"), align: "right", render: (c) => <b>{c.score}</b> },
    { key: "dist", header: tr("disp.distance"), render: (c) => (c.distanceKm == null ? "—" : tr("disp.miEta", { mi: fmt.miles(c.distanceKm), min: c.etaMin! })) },
    { key: "rating", header: tr("disp.rating"), render: (c) => (c.rating != null ? <span className="row gap4">{c.rating}<Icon name="star" size={13} /></span> : tr("disp.noRating")) },
    { key: "day", header: tr("disp.jobsThatDay"), align: "right", render: (c) => c.jobsThatDay },
    { key: "skills", header: tr("disp.skills"), wrap: true, render: (c) => <span className="small">{c.skills.map((s) => names.catalog?.services.find((x) => x.slug === s)).map((s, i) => (s ? names.name(s) : c.skills[i])).join(", ")}</span> },
    {
      key: "flags",
      header: "",
      render: (c) => (
        <div className="row gap4">
          <Badge tone={c.online ? "ok" : "neutral"}>{c.online ? tr("disp.online") : tr("disp.offline")}</Badge>
          {c.favourite && <Badge tone="brand">{tr("disp.favourite")}</Badge>}
          {c.declined && <Badge tone="bad">{tr("disp.declined")}</Badge>}
        </div>
      ),
    },
    {
      key: "act",
      header: "",
      align: "right",
      render: (c) =>
        canAssign ? (
          <button className={`btn ${c.declined ? "ghost" : "secondary"} xs`} disabled={act.busy} onClick={() => void assign(c)}>
            {tr("disp.assign")}
          </button>
        ) : null,
    },
  ];

  return (
    <Card
      title={b ? tr("disp.suggested", { ref: `#${b.ref}` }) : tr("c.loading")}
      actions={
        <Link to={`/bookings/${bookingId}`} className="btn ghost small">
          {tr("disp.openBooking")}
        </Link>
      }
    >
      <ErrorText error={booking.error ?? cands.error} onRetry={() => void refresh()} />
      {b && (
        <div className="row wrap gap8">
          <StatusBadge status={b.status} />
          <span className="muted">
            {[
              b.service ? names.name(b.service) : null,
              b.service?.pricingModel === "per_unit" ? tr("c.units", { n: b.units ?? 1 }) : tr("c.cleanersHours", { cleaners: b.cleaners, hours: b.durationMin / 60 }),
              tr("disp.needed", { assigned: b.partners.length, needed: b.cleaners }),
              [b.address.line1, b.address.area].filter(Boolean).join(", "),
              fmt.dateTime(b.startAt),
            ]
              .filter(Boolean)
              .join(" · ")}
          </span>
          <Badge tone="warn">{startsIn(b.startAt, tr)}</Badge>
        </div>
      )}
      {msg && <Notice tone="ok">{msg}</Notice>}
      <ErrorText error={act.error} />
      <Table columns={columns} rows={cands.data} loading={cands.loading} rowKey={(c) => c.partnerId} empty={<Empty title={tr("disp.noCandidates")} />} />
      {canAssign && (
        <div className="row wrap gap8">
          <button className="btn secondary small" disabled={act.busy} onClick={() => void broadcast()}>
            {tr("disp.broadcast")}
          </button>
        </div>
      )}
    </Card>
  );
}

export function DispatchPage() {
  const tr = useT();
  const fmt = useFmt();
  const names = useNames();
  const today = localToday();
  const { data, error, loading, reload } = useApi<BookingList>(`/v1/admin/bookings${qs({ status: "confirmed,rescheduled", from: today, to: addDays(today, 1), pageSize: 100 })}`);
  const [selected, setSelected] = useState<string | null>(null);
  useRealtime({ "booking.updated": () => void reload() });

  // Soonest first; the API sorts newest first.
  const rows = data ? [...data.rows].sort((a, b) => a.startAt.localeCompare(b.startAt)) : null;

  useEffect(() => {
    if (!selected && rows?.[0]) setSelected(rows[0].id);
  }, [rows, selected]);

  const columns: Column<BookingListRow>[] = [
    { key: "ref", header: tr("c.booking"), render: (r) => <b>#{r.ref}</b> },
    { key: "when", header: tr("c.time"), render: (r) => fmt.dateTime(r.startAt) },
    { key: "service", header: tr("c.service"), render: (r) => names.serviceEn(r.serviceEn) },
    { key: "area", header: tr("c.area"), render: (r) => r.area || "—" },
    { key: "status", header: tr("c.status"), render: (r) => <StatusBadge status={r.status} /> },
  ];

  return (
    <div className="page">
      <PageHeader title={tr("disp.title")} />
      <div className="split side-left">
        <RulesCard />
        <div className="stack">
          <Card title={tr("disp.queue")} actions={data ? <Badge tone={data.total ? "warn" : "ok"}>{data.total}</Badge> : undefined}>
            <ErrorText error={error} onRetry={() => void reload()} />
            <Table columns={columns} rows={rows} loading={loading} rowKey={(r) => r.id} onRowClick={(r) => setSelected(r.id)} selectedKey={selected} empty={<Empty title={tr("disp.queueEmpty")} />} maxHeight={320} />
          </Card>
          {selected ? <Suggestions key={selected} bookingId={selected} onChanged={() => void reload()} /> : rows?.length ? <Card><p className="muted">{tr("disp.pickBooking")}</p></Card> : null}
        </div>
      </div>
    </div>
  );
}
