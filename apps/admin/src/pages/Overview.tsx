import { useState } from "react";
import { Link, useNavigate } from "react-router";
import type { LiveRow, Overview } from "../api/types";
import { useAuth } from "../auth";
import { useLocale } from "../locale";
import { Table, type Column } from "../components/Table";
import { Icon } from "../components/Icon";
import { Card, Empty, ErrorText, Kpi, Money, StatusBadge } from "../components/ui";
import { Skeleton } from "../components/Skeleton";
import { ZoneSelect, useNames } from "../components/pickers";
import { clock, localParts, useFmt, type Fmt } from "../format";
import { qs, useApi, useInterval } from "../hooks";
import { useRealtime } from "../realtime";
import { useT, type Tr } from "../strings";
import { AlertRow } from "./ops/alerts";

function change(now: number, before: number): { text: string; tone: "up" | "down" | "muted" } | null {
  if (!before) return null;
  const pct = Math.round(((now - before) / before) * 100);
  return { text: `${pct >= 0 ? "+" : "−"}${Math.abs(pct)}%`, tone: pct > 0 ? "up" : pct < 0 ? "down" : "muted" };
}

/** Short "when" text for a live job (late, checked in, start time…). */
export function etaText(r: LiveRow, tr: Tr, fmt: Fmt): string {
  const p = r.partners[0];
  if ((r.lateMinutes ?? 0) > 0 && ["partner_assigned", "on_the_way"].includes(r.status)) return tr("ov.lateBy", { n: r.lateMinutes ?? 0 });
  if (r.status === "arrived" && p?.checkedInAt) return tr("ov.checkedIn", { time: fmt.time(p.checkedInAt) });
  if (r.status === "in_progress" && p?.checkedInAt) return tr("ov.inProgressSince", { time: fmt.time(p.checkedInAt) });
  if (["completed", "closed", "disputed"].includes(r.status)) return tr("ov.doneAt", { time: fmt.time(r.endAt) });
  return tr("ov.startsAt", { time: fmt.time(r.startAt) });
}

function HourChart({ today, lastWeek }: { today: Record<string, number>; lastWeek: Record<string, number> }) {
  const tr = useT();
  const { locale } = useLocale();
  const hours = Array.from({ length: 17 }, (_, i) => String(i + 6).padStart(2, "0"));
  const max = Math.max(4, ...hours.map((h) => Math.max(today[h] ?? 0, lastWeek[h] ?? 0)));
  const step = Math.ceil(max / 4);
  const top = step * 4;
  const W = 640, H = 220, L = 32, B = 24, T = 10;
  const plotH = H - B - T;
  const gw = (W - L) / hours.length;
  const bw = Math.max(4, gw / 2 - 3);
  const y = (v: number) => T + plotH - (v / top) * plotH;
  return (
    <div className="chart">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={tr("ov.chartLabel")}>
        {[0, 1, 2, 3, 4].map((i) => (
          <g key={i}>
            <line x1={L} x2={W} y1={y(i * step)} y2={y(i * step)} stroke="var(--color-gray-200)" />
            <text x={L - 6} y={y(i * step) + 4} textAnchor="end">
              {i * step}
            </text>
          </g>
        ))}
        {hours.map((h, i) => {
          const x = L + i * gw + (gw - bw * 2 - 2) / 2;
          const a = today[h] ?? 0;
          const b = lastWeek[h] ?? 0;
          return (
            <g key={h}>
              <rect x={x} y={y(b)} width={bw} height={y(0) - y(b)} rx={2} fill="var(--color-gray-300)">
                <title>{`${clock(h, locale)} · ${tr("ov.lastWeek")}: ${b}`}</title>
              </rect>
              <rect x={x + bw + 2} y={y(a)} width={bw} height={y(0) - y(a)} rx={2} fill="var(--color-primary-700)">
                <title>{`${clock(h, locale)} · ${tr("ov.today")}: ${a}`}</title>
              </rect>
              {i % 2 === 0 && (
                <text x={L + i * gw + gw / 2} y={H - 6} textAnchor="middle">
                  {clock(h, locale, { minutes: false })}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      <div className="legend">
        <span>
          <i style={{ background: "var(--color-primary-700)" }} />
          {tr("ov.today")}
        </span>
        <span>
          <i style={{ background: "var(--color-gray-300)" }} />
          {tr("ov.lastWeek")}
        </span>
      </div>
    </div>
  );
}

/** Today's visits as one bar: completed, running, not started. */
function TodayWork({ work }: { work: Overview["todayWork"] }) {
  const tr = useT();
  const parts = [
    { n: work.done, label: tr("ov.completed"), cls: "done" },
    { n: work.running, label: tr("ov.running"), cls: "run" },
    { n: work.notStarted, label: tr("ov.notStarted"), cls: "wait" },
  ];
  return (
    <>
      <div className="workbar" aria-hidden>
        {parts.map((p) => (p.n > 0 ? <i key={p.cls} className={p.cls} style={{ flexGrow: p.n }} /> : null))}
      </div>
      <div className="workkey">
        {parts.map((p) => (
          <span key={p.cls}>
            <b>{p.n}</b> {p.label}
          </span>
        ))}
      </div>
    </>
  );
}

function WeekRevenue({ days }: { days: Overview["weekRevenue"] }) {
  const { locale } = useLocale();
  const fmt = useFmt();
  const max = Math.max(1, ...days.map((d) => d.revenueFils));
  return (
    <div className="weekbars">
      {days.map((d) => (
        <div key={d.date}>
          <div className="weekbar">
            <i style={{ height: `${(d.revenueFils / max) * 100}%` }} />
          </div>
          <strong>{new Date(`${d.date}T12:00:00`).toLocaleDateString(locale === "es" ? "es-US" : "en-US", { weekday: "short" })}</strong>
          <span>{d.revenueFils ? fmt.money(d.revenueFils) : "—"}</span>
        </div>
      ))}
    </div>
  );
}

function Decision({ n, title, to, linkText }: { n: number; title: string; to: string; linkText: string }) {
  return (
    <Link className="decision" to={to}>
      <b>{n}</b>
      <span>
        <strong>{title}</strong>
        <small>{linkText} →</small>
      </span>
    </Link>
  );
}

export function OverviewPage() {
  const tr = useT();
  const fmt = useFmt();
  const navigate = useNavigate();
  const { user } = useAuth();
  const names = useNames();
  const { t } = useLocale();
  const [zoneId, setZoneId] = useState("");
  const { data, error, loading, reload } = useApi<Overview>(`/v1/admin/overview${qs({ zoneId })}`);
  useInterval(() => void reload(), 45_000);
  useRealtime({ "booking.updated": () => void reload(), alert: () => void reload(), "alert.resolved": () => void reload() });

  const hour = Number(localParts(new Date()).time.slice(0, 2));
  const first = (user?.name ?? "").split(/\s+/)[0] ?? "";
  const greet = tr(hour < 12 ? "ov.morning" : hour < 18 ? "ov.afternoon" : "ov.evening", { name: first });

  const columns: Column<LiveRow>[] = [
    { key: "ref", header: tr("c.booking"), render: (r) => <Link to={`/bookings/${r.id}`} onClick={(e) => e.stopPropagation()}>#{r.ref}</Link> },
    { key: "customer", header: tr("c.customer"), render: (r) => r.customer ?? "—" },
    { key: "service", header: tr("c.service"), render: (r) => `${names.serviceEn(r.serviceEn)} · ${tr("c.hours", { n: r.durationMin / 60 })}` },
    { key: "area", header: tr("c.area"), render: (r) => r.area || "—" },
    { key: "partner", header: tr("c.partner"), render: (r) => (r.partners.length ? r.partners.map((p) => p.name).join(", ") : <span className="muted">{tr("c.unassigned")}</span>) },
    { key: "status", header: tr("c.status"), render: (r) => <StatusBadge status={r.status} /> },
    { key: "eta", header: tr("ov.colEta"), render: (r) => <span className={(r.lateMinutes ?? 0) > 0 && ["partner_assigned", "on_the_way"].includes(r.status) ? "kpi-hint bad" : undefined}>{etaText(r, tr, fmt)}</span> },
    { key: "total", header: tr("c.total"), align: "right", render: (r) => <Money fils={r.totalFils} /> },
  ];

  const bookingsChange = data ? change(data.bookingsToday, data.bookingsLastWeek) : null;
  const revenueChange = data ? change(data.revenueTodayFils, data.revenueLastWeekFils) : null;

  return (
    <div className="page">
      <header className="page-head">
        <div className="page-head-text">
          <div className="eyebrow">{tr("ov.eyebrow")}</div>
          <h1 className="h1">{tr("ov.title")}</h1>
          <div className="muted">{`${greet} · ${zoneId ? names.zone(zoneId) : tr("c.allZones")}`}</div>
        </div>
        <div className="row wrap gap8">
          <div className="toolbar">
            <ZoneSelect value={zoneId} onChange={setZoneId} />
          </div>
          <Link to="/bookings/new" className="btn primary small">
            <Icon name="plus" size={16} />
            {tr("ov.newBooking")}
          </Link>
        </div>
      </header>
      <ErrorText error={error} onRetry={() => void reload()} />
      {loading && !data ? (
        <section className="grid kpis" role="status" aria-busy="true">
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="card kpi" aria-hidden>
              <Skeleton w="50%" h={12} />
              <Skeleton w="35%" h={26} />
              <Skeleton w="60%" h={10} />
            </div>
          ))}
        </section>
      ) : data ? (
        <>
          <section className="grid kpis" aria-label={tr("ov.bookingsToday")}>
            <Kpi to="/bookings?status=requested,confirmed,rescheduled" label={tr("ov.bookingsToday")} icon="calendar" value={fmt.num(data.bookingsToday)} hint={bookingsChange ? tr("ov.vsLastWeek", { pct: bookingsChange.text }) : undefined} tone={bookingsChange?.tone} trend={bookingsChange?.tone} />
            <Kpi icon="route" label={tr("ov.liveJobs")} value={fmt.num(data.liveJobs)} hint={tr("ov.liveSplit", { inProgress: data.inProgress, onTheWay: data.onTheWay })} />
            <Kpi label={tr("ov.revenueToday")} icon="wallet" value={fmt.money(data.revenueTodayFils)} hint={revenueChange ? tr("ov.vsLastWeek", { pct: revenueChange.text }) : undefined} tone={revenueChange?.tone} trend={revenueChange?.tone} />
            <Kpi icon="check-circle" label={tr("ov.completionRate")} value={fmt.pct(data.completionRatePct)} hint={tr("ov.last7")} />
            <Kpi icon="clock" label={tr("ov.lateArrivals")} value={fmt.num(data.lateArrivals)} hint={tr("ov.over15", { n: data.lateOver15 })} tone={data.lateOver15 ? "warn" : "muted"} />
            <Kpi icon="alert-triangle" label={tr("ov.openDisputes")} value={fmt.num(data.openDisputes)} hint={tr("ov.supportOpen", { n: data.support.open })} tone={data.openDisputes ? "bad" : "muted"} />
          </section>

          <section className="split">
            <div className="stack">
              <Card title={tr("ov.todayWork")} actions={<span className="small muted">{fmt.dateTime(new Date().toISOString(), { year: true }).split(" · ")[0]}</span>}>
                <TodayWork work={data.todayWork} />
              </Card>
              <Card title={tr("ov.weekRevenue")} actions={<strong>{fmt.money(data.weekRevenue.reduce((sum, d) => sum + d.revenueFils, 0))}</strong>}>
                <WeekRevenue days={data.weekRevenue} />
              </Card>
              <Card title={tr("ov.liveTable")} actions={<Link to="/live" className="btn ghost small">{tr("ov.openLive")}</Link>} pad>
                <Table columns={columns} rows={data.liveTable} loading={loading} rowKey={(r) => r.id} onRowClick={(r) => navigate(`/bookings/${r.id}`)} empty={<Empty title={tr("ov.noLive")} />} maxHeight={520} />
              </Card>
              <Card title={tr("ov.byHour")} actions={<span className="small muted">{tr("ov.byHourSub")}</span>}>
                <HourChart today={data.byHourToday} lastWeek={data.byHourLastWeek} />
              </Card>
            </div>
            <div className="stack">
              <Card title={tr("ov.decisions")}>
                <div className="stack tight">
                  {data.toAssign > 0 && <Decision n={data.toAssign} title={tr("ov.needCleaner")} to="/dispatch" linkText={t("admin.nav.dispatch")} />}
                  {data.toApprove > 0 && <Decision n={data.toApprove} title={tr("ov.toApprove")} to="/bookings?status=requested" linkText={t("admin.nav.bookings")} />}
                  {data.partnerApplications > 0 && <Decision n={data.partnerApplications} title={tr("alert.approval")} to="/partners?tab=queue" linkText={t("admin.nav.partners")} />}
                  {data.support.open > 0 && <Decision n={data.support.open} title={tr("ov.supportIssues", { n: data.support.open })} to="/support" linkText={t("admin.nav.support")} />}
                  {data.needsAttention.map((a, i) => (
                    <AlertRow key={`${a.type}-${a.bookingId ?? a.meta?.sosId ?? i}`} alert={a} action={a.bookingId ? <Link className="btn ghost xs" to={`/bookings/${a.bookingId}`}>{tr("c.open")}</Link> : a.type === "sos" ? <Link className="btn ghost xs" to="/live">{tr("c.open")}</Link> : undefined} />
                  ))}
                  {!data.toAssign && !data.toApprove && !data.partnerApplications && !data.support.open && !data.needsAttention.length && <p className="muted">{tr("ov.allClear")}</p>}
                </div>
              </Card>
              <Card title={tr("ov.byService")}>
                {data.serviceTotals.length ? (
                  data.serviceTotals.map((x) => (
                    <div key={x.serviceEn} className="pipe">
                      <div>
                        <span>{names.serviceEn(x.serviceEn)}</span>
                        <Money fils={x.totalFils} />
                      </div>
                      <i style={{ width: `${(x.totalFils / Math.max(1, data.serviceTotals[0]!.totalFils)) * 100}%` }} />
                    </div>
                  ))
                ) : (
                  <p className="muted">{tr("ov.noServiceTotals")}</p>
                )}
              </Card>
            </div>
          </section>
        </>
      ) : null}
    </div>
  );
}
