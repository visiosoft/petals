import { Icon } from "../components/Icon";
import { useState } from "react";
import { Link } from "react-router";
import { qs, useApi } from "../hooks";
import { useT } from "../strings";
import { useFmt } from "../format";
import type { Reports } from "../api/types";
import { Bar, Card, Empty, ErrorText, Loading, PageHeader } from "../components/ui";
import { Table, type Column } from "../components/Table";
import { Select } from "../components/Field";
import { useNames, ZoneSelect } from "../components/pickers";
import { downloadCsv } from "./money/download";
import "../styles/money.css";

export function ReportsPage() {
  const tr = useT();
  const fmt = useFmt();
  const { serviceEn } = useNames();
  const [months, setMonths] = useState("6");
  const [zoneId, setZoneId] = useState("");
  const r = useApi<Reports>(`/v1/admin/reports${qs({ months, zoneId })}`);
  const d = r.data;
  const latest = d?.months[d.months.length - 1];

  function exportCsv() {
    if (!d) return;
    const rows: Record<string, unknown>[] = [
      ...d.revenueByMonth.map((m) => ({ section: "revenue", key: m.month, value: (m.revenueFils / 100).toFixed(2), extra: m.bookings })),
      ...d.serviceMix.map((m) => ({ section: "service_mix", key: m.service, value: m.pct, extra: m.count })),
      ...d.cancellationReasons.map((m) => ({ section: "cancellations", key: m.reason, value: m.pct, extra: m.count })),
      ...d.repeatRate.map((m) => ({ section: "repeat_rate", key: m.cohort, value: m.customers, extra: [m.m1, m.m2, m.m3].map((x) => x ?? "").join("/") })),
      ...d.partnerPerformance.map((p) => ({ section: "partners", key: p.name, value: p.score, extra: `${p.jobs} jobs, ${p.rating}, ${p.onTimePct}%` })),
    ];
    downloadCsv(rows, `report-${d.months[0]}-${latest}.csv`);
  }

  const cohortCols: Column<Reports["repeatRate"][number]>[] = [
    { key: "cohort", header: tr("rep.cohort"), render: (c) => fmt.month(c.cohort, true) },
    { key: "customers", header: tr("rep.customers"), align: "right", render: (c) => fmt.num(c.customers) },
    ...(["m1", "m2", "m3"] as const).map((k) => ({
      key: k,
      header: k.toUpperCase(),
      align: "center" as const,
      render: (c: Reports["repeatRate"][number]) => (c[k] == null ? <span className="muted">—</span> : <CohortCell pct={c[k]!} />),
    })),
  ];

  const perfCols: Column<Reports["partnerPerformance"][number]>[] = [
    { key: "name", header: tr("c.partner"), render: (p) => <Link to={`/partners/${p.id}`}>{p.name}</Link> },
    { key: "jobs", header: tr("rep.jobs"), align: "right", render: (p) => fmt.num(p.jobs) },
    { key: "rating", header: tr("rep.rating"), align: "right", render: (p) => (p.rating ? <span className="row gap4">{p.rating.toFixed(1)}<Icon name="star" size={13} /></span> : "—") },
    { key: "onTime", header: tr("rep.onTime"), align: "right", render: (p) => `${p.onTimePct}%` },
    { key: "score", header: tr("rep.score"), align: "right", render: (p) => <b>{p.score}</b> },
  ];

  return (
    <div className="page">
      <PageHeader
        title={tr("rep.title")}
        subtitle={d && latest ? `${fmt.month(d.months[0]!, true)} – ${fmt.month(latest)}` : undefined}
        actions={
          <div className="toolbar">
            <Select
              value={months}
              onChange={(e) => setMonths(e.target.value)}
              aria-label={tr("rep.period")}
              options={["3", "6", "12"].map((m) => ({ value: m, label: tr("rep.lastMonths", { n: m }) }))}
            />
            <ZoneSelect value={zoneId} onChange={setZoneId} />
            <button className="btn secondary small" disabled={!d} onClick={exportCsv}>
              {tr("c.export")}
            </button>
          </div>
        }
      />
      <ErrorText error={r.error} onRetry={() => void r.reload()} />
      {!d && r.loading && <Loading />}
      {d && (
        <>
          <Card title={tr("rep.revenue")} actions={<span className="muted small">{tr("rep.revenueHint")}</span>}>
            <RevenueChart data={d.revenueByMonth} />
          </Card>
          <div className="grid two">
            <Card title={tr("rep.mix", { month: latest ? fmt.month(latest, true) : "" })}>
              {d.serviceMix.length ? (
                <div className="stack gap8">
                  {d.serviceMix.map((m) => (
                    <div key={m.service} className="mix-row" title={tr("rep.countTitle", { n: m.count })}>
                      <span>{serviceEn(m.service)}</span>
                      <Bar pct={m.pct} />
                      <b className="right">{m.pct}%</b>
                    </div>
                  ))}
                </div>
              ) : (
                <Empty title={tr("rep.noData")} />
              )}
            </Card>
            <Card title={tr("rep.cancellations", { month: latest ? fmt.month(latest, true) : "" })}>
              {d.cancellationReasons.length ? (
                <div className="stack gap8">
                  {d.cancellationReasons.map((m) => (
                    <div key={m.reason} className="mix-row" title={tr("rep.countTitle", { n: m.count })}>
                      <span>{m.reason === "Other" ? tr("rep.other") : m.reason}</span>
                      <Bar pct={m.pct} tone="warn" />
                      <b className="right">{m.pct}%</b>
                    </div>
                  ))}
                </div>
              ) : (
                <Empty title={tr("rep.noCancellations")} />
              )}
            </Card>
          </div>
          <div className="grid two">
            <Card title={tr("rep.repeat")} actions={<span className="muted small">{tr("rep.repeatHint")}</span>}>
              <div className="cohort">
                <Table columns={cohortCols} rows={d.repeatRate} rowKey={(c) => c.cohort} compact empty={<Empty title={tr("rep.noData")} />} />
              </div>
            </Card>
            <Card title={tr("rep.partners")}>
              <Table columns={perfCols} rows={d.partnerPerformance} rowKey={(p) => p.id} compact empty={<Empty title={tr("rep.noData")} />} />
            </Card>
          </div>
        </>
      )}
    </div>
  );
}

function CohortCell({ pct }: { pct: number }) {
  // Darker teal for higher repeat rates.
  const alpha = Math.min(0.85, 0.08 + pct / 100);
  return (
    <span style={{ display: "inline-block", minWidth: 48, padding: "2px 8px", borderRadius: 8, background: `rgba(15,118,110,${alpha})`, color: pct > 45 ? "#fff" : "#14201F", fontWeight: 700 }}>
      {pct}%
    </span>
  );
}

function RevenueChart({ data }: { data: Reports["revenueByMonth"] }) {
  const tr = useT();
  const fmt = useFmt();
  const W = 640;
  const H = 240;
  const left = 64;
  const bottom = 28;
  const top = 24;
  const max = Math.max(1, ...data.map((d) => d.revenueFils));
  // Round the axis top up to a "nice" number.
  const pow = Math.pow(10, Math.floor(Math.log10(max)));
  const niceMax = Math.ceil(max / pow) * pow;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => f * niceMax);
  const plotH = H - bottom - top;
  const slot = (W - left) / Math.max(1, data.length);
  const barW = Math.min(56, slot * 0.6);
  const y = (v: number) => top + plotH - (v / niceMax) * plotH;
  const short = (fils: number) => {
    const dollars = fils / 100;
    return dollars >= 1_000_000 ? `$${(dollars / 1_000_000).toFixed(2)}M` : dollars >= 1000 ? `$${(dollars / 1000).toFixed(1)}k` : `$${dollars.toFixed(0)}`;
  };
  if (!data.length) return <Empty title={tr("rep.noData")} />;
  return (
    <div className="chart">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={tr("rep.revenue")}>
        {ticks.map((v) => (
          <g key={v}>
            <line x1={left} x2={W} y1={y(v)} y2={y(v)} stroke="#ECEFEE" />
            <text x={left - 8} y={y(v) + 4} textAnchor="end">
              {short(v)}
            </text>
          </g>
        ))}
        {data.map((d, i) => {
          const x = left + slot * i + (slot - barW) / 2;
          const h = (d.revenueFils / niceMax) * plotH;
          const last = i === data.length - 1;
          return (
            <g key={d.month}>
              <title>{`${fmt.month(d.month)}: ${fmt.money(d.revenueFils)} · ${tr("rep.bookingsN", { n: d.bookings })}`}</title>
              <rect x={x} y={y(d.revenueFils)} width={barW} height={Math.max(0, h)} rx={6} fill={last ? "#0F766E" : "#99D5CF"} />
              {d.revenueFils > 0 && (
                <text x={x + barW / 2} y={y(d.revenueFils) - 6} textAnchor="middle" style={{ fontWeight: 700 }}>
                  {short(d.revenueFils)}
                </text>
              )}
              <text x={x + barW / 2} y={H - 8} textAnchor="middle">
                {fmt.month(d.month, true)}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
