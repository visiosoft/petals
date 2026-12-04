import { Icon } from "../components/Icon";
import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { REFUND_LIMIT_FILS } from "@petals/shared";
import { api } from "../auth";
import { useAction, useApi, usePermission } from "../hooks";
import { useLocale } from "../locale";
import { useRealtime } from "../realtime";
import { useT, type StringKey, type Tr } from "../strings";
import { metersToFeet, toFils, useFmt } from "../format";
import type { IssueDetail, IssueListRow, IssueStatus, ResolutionOption } from "../api/types";
import { Badge, Card, Empty, ErrorText, KV, Loading, Money, Notice, PageHeader, StatusBadge, Tabs, type Tone } from "../components/ui";
import { Modal } from "../components/Modal";
import { Field, FormGrid, MoneyInput, Radio, Select, TextArea, TextInput } from "../components/Field";
import { MapView, type MapPoint } from "../components/MapView";
import "../styles/money.css";

type Tab = "open" | "disputes" | "mine" | "resolved";

const ISSUE_TYPES = ["missed_area", "damage", "late", "behaviour", "billing", "other", "incident", "payout"] as const;

export function typeLabel(tr: Tr, type: string) {
  return (ISSUE_TYPES as readonly string[]).includes(type) ? tr(`sup.type.${type as (typeof ISSUE_TYPES)[number]}`) : type;
}

const STATUS_TONE: Record<IssueStatus, Tone> = { open: "info", waiting_customer: "warn", escalated: "bad", resolved: "ok" };

function IssueStatusBadge({ status }: { status: IssueStatus }) {
  const tr = useT();
  return <Badge tone={STATUS_TONE[status] ?? "neutral"}>{tr(`sup.status.${status}`)}</Badge>;
}

function useAge() {
  const tr = useT();
  return (iso: string) => {
    const min = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60_000));
    if (min < 60) return tr("sup.age.m", { n: min });
    if (min < 48 * 60) return tr("sup.age.h", { n: Math.round(min / 60) });
    return tr("sup.age.d", { n: Math.round(min / 1440) });
  };
}

export function SupportPage() {
  const tr = useT();
  const { id } = useParams();
  const navigate = useNavigate();
  const age = useAge();
  const [tab, setTab] = useState<Tab>("open");
  const open = useApi<IssueListRow[]>("/v1/admin/issues?status=open");
  const mine = useApi<IssueListRow[]>(tab === "mine" ? "/v1/admin/issues?mine=1" : null);
  const resolved = useApi<IssueListRow[]>(tab === "resolved" ? "/v1/admin/issues?status=resolved" : null);
  const [detailKey, setDetailKey] = useState(0);

  const reloadAll = () => {
    void open.reload();
    if (tab === "mine") void mine.reload();
    if (tab === "resolved") void resolved.reload();
    setDetailKey((k) => k + 1);
  };
  useRealtime({ alert: reloadAll, "issue.message": reloadAll, "issue.updated": reloadAll });

  const openRows = open.data ?? [];
  const disputes = openRows.filter((i) => i.isDispute);
  const rows = tab === "open" ? open.data : tab === "disputes" ? (open.data ? disputes : null) : tab === "mine" ? mine.data : resolved.data;
  const listState = tab === "mine" ? mine : tab === "resolved" ? resolved : open;

  return (
    <div className="page">
      <PageHeader title={tr("sup.title")} subtitle={open.data ? tr("sup.subtitle", { open: openRows.length, disputes: disputes.length }) : undefined} />
      <div className="sup-layout">
        <Card pad={false}>
          <div style={{ padding: "8px 12px 0" }}>
            <Tabs<Tab>
              tabs={[
                { key: "open", label: tr("sup.tab.open"), count: open.data ? openRows.length : null },
                { key: "disputes", label: tr("sup.tab.disputes"), count: open.data ? disputes.length : null },
                { key: "mine", label: tr("sup.tab.mine"), count: mine.data?.length ?? null },
                { key: "resolved", label: tr("sup.tab.resolved") },
              ]}
              value={tab}
              onChange={setTab}
            />
          </div>
          <div className="issue-list" style={{ padding: 8 }}>
            <ErrorText error={listState.error} onRetry={() => void listState.reload()} />
            {!rows && listState.loading && <Loading />}
            {rows && rows.length === 0 && <Empty title={tr("sup.noIssues")} />}
            {rows?.map((i) => (
              <Link key={i.id} to={`/support/${i.id}`} className={`issue-item${i.id === id ? " on" : ""}${i.priority === "urgent" ? " urgent" : ""}`}>
                <div className="top">
                  <span className="title">
                    {i.ref} · {typeLabel(tr, i.type)}
                  </span>
                  <span className="row gap4">
                    {i.isDispute && <Badge tone="warn">{tr("sup.dispute")}</Badge>}
                    {i.priority === "urgent" && <Badge tone="bad">{tr("sup.urgent")}</Badge>}
                    {i.raisedByRole === "partner" && <Badge tone="info">{tr("c.partner")}</Badge>}
                  </span>
                </div>
                <span className="small muted">
                  {i.customerName ?? "—"}
                  {i.bookingRef ? ` · ${i.bookingRef}` : ""}
                </span>
                <span className="small muted ellipsis" style={{ maxWidth: "100%" }}>
                  {i.description}
                </span>
                <span className="row gap8 small">
                  <IssueStatusBadge status={i.status} />
                  <span className="hint">{age(i.createdAt)}</span>
                </span>
              </Link>
            ))}
          </div>
        </Card>
        {id ? (
          <IssueView key={id} id={id} refreshKey={detailKey} onChanged={reloadAll} onBack={() => navigate("/support")} />
        ) : (
          <Card>
            <Empty title={tr("sup.pickIssue")} hint={tr("sup.pickIssueHint")} />
          </Card>
        )}
      </div>
    </div>
  );
}

function IssueView({ id, refreshKey, onChanged, onBack }: { id: string; refreshKey: number; onChanged: () => void; onBack: () => void }) {
  const tr = useT();
  const fmt = useFmt();
  const { locale } = useLocale();
  const { role } = usePermission();
  const issue = useApi<IssueDetail>(`/v1/admin/issues/${id}`);
  const reloadIssue = issue.reload;
  useEffect(() => {
    if (refreshKey) void reloadIssue();
  }, [refreshKey, reloadIssue]);
  const [dialog, setDialog] = useState<"offer" | "resolve" | null>(null);
  const escalate = useAction();

  if (issue.loading && !issue.data) return <Card><Loading /></Card>;
  if (issue.error && !issue.data) return <Card><ErrorText error={issue.error} onRetry={() => void issue.reload()} /></Card>;
  const d = issue.data;
  if (!d) return null;
  const b = d.booking;
  const done = d.status === "resolved";
  const limit = REFUND_LIMIT_FILS[role];
  const refundable = b ? b.paidFils - b.refundedFils : 0;
  const reload = () => {
    void issue.reload();
    onChanged();
  };

  return (
    <div className="stack">
      <Card>
        <div className="row between wrap gap12">
          <div className="stack gap4" style={{ minWidth: 0 }}>
            <button className="link-btn small" onClick={onBack} style={{ alignSelf: "flex-start" }}>
              <Icon name="chevron-left" size={14} /> {tr("sup.backToList")}
            </button>
            <h2 className="h2">
              {d.ref} · “{d.description.length > 80 ? `${d.description.slice(0, 80)}…` : d.description}”
            </h2>
            <span className="muted small">
              {b ? (
                <>
                  <Link to={`/bookings/${b.id}`}>{b.ref}</Link>
                  {" · "}
                  {b.service ? (locale === "es" ? b.service.nameEs : b.service.nameEn) : "—"}
                  {" · "}
                  {fmt.dateTime(b.startAt)}
                  {d.partner ? ` · ${d.partner.name ?? ""}` : ""}
                  {" · "}
                  {tr("sup.paid", { amount: fmt.money(b.paidFils - b.refundedFils) })}
                </>
              ) : (
                tr("sup.noBooking")
              )}
            </span>
          </div>
          <div className="row gap8 wrap">
            {d.isDispute && <Badge tone="warn">{tr("sup.dispute")}</Badge>}
            {d.priority === "urgent" && <Badge tone="bad">{tr("sup.urgent")}</Badge>}
            <IssueStatusBadge status={d.status} />
            {b && <StatusBadge status={b.status} />}
          </div>
        </div>
        <KV
          items={[
            [tr("sup.type"), typeLabel(tr, d.type)],
            [tr("c.customer"), d.customer ? <Link to={`/customers?id=${d.customer.id}`}>{d.customer.name ?? fmt.phone(d.customer.phone)}</Link> : "—"],
            [tr("c.partner"), d.partner ? <Link to={`/partners/${d.partner.id}`}>{d.partner.name ?? "—"}</Link> : "—"],
            [tr("sup.opened"), fmt.dateTime(d.createdAt)],
            ...(d.resolvedAt ? ([[tr("sup.resolvedAt"), fmt.dateTime(d.resolvedAt)]] as [string, string][]) : []),
            ...(d.partnerOutcome
              ? ([[tr("sup.partnerOutcome"), d.partnerOutcome === "deduct" ? tr("sup.outcome.deductAmount", { amount: fmt.money(d.partnerDeductionFils ?? 0) }) : tr("sup.outcome.none")]] as [string, string][])
              : []),
          ]}
        />
        {!done && (
          <div className="row gap8 wrap">
            <button className="btn secondary small" onClick={() => setDialog("offer")}>
              {tr("sup.offer")}
            </button>
            <button className="btn primary small" onClick={() => setDialog("resolve")}>
              {d.isDispute ? tr("sup.resolveDispute") : tr("sup.resolve")}
            </button>
            {d.status !== "escalated" && (
              <button className="btn ghost small" disabled={escalate.busy} onClick={() => void escalate.run(() => api.post(`/v1/admin/issues/${d.id}/escalate`), reload)}>
                {tr("sup.escalate")}
              </button>
            )}
          </div>
        )}
        <ErrorText error={escalate.error} />
      </Card>

      <div className="grid two">
        <Evidence d={d} />
        <div className="stack">
          <Conversation d={d} onSent={() => void issue.reload()} />
          <Card title={tr("sup.resolution")}>
            {d.offeredResolutions?.length ? (
              <div className="stack gap8">
                <span className="hint">{tr("sup.offeredHint")}</span>
                {d.offeredResolutions.map((o) => (
                  <div key={o.id} className={`resolution${d.chosenResolution === o.id ? " chosen" : ""}`}>
                    <div className="stack gap4">
                      <span className="strong">{o.label}</span>
                      <span className="small muted">{tr(`sup.kind.${o.kind}`)}</span>
                    </div>
                    <div className="row gap8">
                      {o.kind !== "reclean" && <Money fils={o.amountFils} strong />}
                      {d.chosenResolution === o.id && <Badge tone="ok">{tr("sup.chosen")}</Badge>}
                    </div>
                  </div>
                ))}
                {!d.chosenResolution && d.status === "waiting_customer" && <Notice tone="warn">{tr("sup.waitingChoice")}</Notice>}
              </div>
            ) : (
              <span className="muted small">{tr("sup.noOffer")}</span>
            )}
          </Card>
        </div>
      </div>

      {dialog === "offer" && (
        <OfferDialog
          d={d}
          limit={limit}
          refundable={refundable}
          onClose={() => setDialog(null)}
          onDone={() => {
            setDialog(null);
            reload();
          }}
        />
      )}
      {dialog === "resolve" && (
        <ResolveDialog
          d={d}
          limit={limit}
          refundable={refundable}
          onClose={() => setDialog(null)}
          onDone={() => {
            setDialog(null);
            reload();
          }}
        />
      )}
    </div>
  );
}

function Evidence({ d }: { d: IssueDetail }) {
  const tr = useT();
  const fmt = useFmt();
  const b = d.booking;
  const before = b?.photos.filter((p) => p.kind === "before") ?? [];
  const after = b?.photos.filter((p) => p.kind === "after") ?? [];
  const other = b?.photos.filter((p) => p.kind !== "before" && p.kind !== "after") ?? [];
  const checklistDone = b?.checklist.filter((c) => c.done).length ?? 0;
  const skipped = b?.checklist.filter((c) => !c.done) ?? [];
  const gpsFirst = d.gps[0];
  const gpsLast = d.gps[d.gps.length - 1];

  const points: MapPoint[] = useMemo(() => {
    const pts: MapPoint[] = [];
    if (b) pts.push({ id: "addr", lat: b.address.lat, lng: b.address.lng, color: "#FF6B5B", radius: 9, label: tr("sup.address") });
    if (gpsLast) pts.push({ id: "last", lat: gpsLast.lat, lng: gpsLast.lng, color: "#0F766E", label: tr("sup.lastPing", { time: fmt.time(gpsLast.at) }) });
    return pts;
  }, [b, gpsLast, tr, fmt]);

  return (
    <Card title={tr("sup.evidence")}>
      <section className="stack gap8">
        <h3 className="section-title">{tr("sup.customerPhotos")}</h3>
        {d.photos.length ? (
          <div className="photos">
            {d.photos.map((p, i) => (
              <a key={p.id} className="photo" href={p.url} target="_blank" rel="noreferrer">
                <img src={p.url} alt={tr("sup.customerPhotoN", { n: i + 1 })} loading="lazy" />
                {tr("sup.customerPhotoN", { n: i + 1 })}
              </a>
            ))}
          </div>
        ) : (
          <span className="muted small">{tr("sup.noPhotos")}</span>
        )}
      </section>

      {b && (
        <section className="stack gap8">
          <h3 className="section-title">{tr("sup.jobPhotos", { before: before.length, after: after.length })}</h3>
          {b.photos.length ? (
            <div className="photos">
              {[...before, ...after, ...other].map((p) => (
                <a key={p.id} className="photo" href={p.url} target="_blank" rel="noreferrer">
                  <img src={p.url} alt="" loading="lazy" />
                  {(p.kind === "before" ? tr("sup.before") : p.kind === "after" ? tr("sup.after") : p.kind) + (p.room ? ` · ${p.room}` : "")}
                </a>
              ))}
            </div>
          ) : (
            <span className="muted small">{tr("sup.noPhotos")}</span>
          )}
        </section>
      )}

      {b && (
        <section className="stack gap8">
          <h3 className="section-title">{tr("sup.gpsLog")}</h3>
          {b.partners.map((p) => (
            <div key={p.id} className="evidence-row">
              <span className="muted">{p.checkedInAt ? fmt.time(p.checkedInAt) : "—"}</span>
              <span>
                {p.checkedInAt
                  ? tr("sup.checkedIn", { name: p.name ?? "", ft: p.checkInDistanceM != null ? metersToFeet(p.checkInDistanceM) : "?" })
                  : tr("sup.notCheckedIn", { name: p.name ?? "" })}
              </span>
              <span className={p.checkedInAt && !p.checkInFlagged ? "ok-mark" : "bad-mark"}><Icon name={p.checkedInAt && !p.checkInFlagged ? "check" : "alert-circle"} size={16} strokeWidth={2.25} /></span>
            </div>
          ))}
          {gpsFirst && gpsLast ? (
            <div className="evidence-row">
              <span className="muted">
                {fmt.time(gpsFirst.at)}–{fmt.time(gpsLast.at)}
              </span>
              <span>{tr("sup.gpsPoints", { n: d.gps.length })}</span>
              <span />
            </div>
          ) : (
            <span className="muted small">{tr("sup.noGps")}</span>
          )}
          {b.completedAt && (
            <div className="evidence-row">
              <span className="muted">{fmt.time(b.completedAt)}</span>
              <span>{tr("sup.completedAt")}</span>
              <span className="ok-mark"><Icon name="check" size={16} strokeWidth={2.5} /></span>
            </div>
          )}
          {(d.gps.length > 0 || b) && <MapView points={points} line={d.gps.map((g) => [g.lat, g.lng] as [number, number])} height={220} />}
        </section>
      )}

      {b && (
        <section className="stack gap8">
          <h3 className="section-title">{tr("sup.checklist")}</h3>
          <span>{tr("sup.checklistDone", { done: checklistDone, total: b.checklist.length })}</span>
          {skipped.map((c) => (
            <div key={c.id} className="evidence-row">
              <span className="muted">{c.room}</span>
              <span>
                {c.task}
                {c.skippedReason ? ` · ${c.skippedReason}` : ""}
              </span>
              <span className="bad-mark"><Icon name="x" size={16} strokeWidth={2.5} /></span>
            </div>
          ))}
        </section>
      )}

      {b && (
        <section className="stack gap8">
          <h3 className="section-title">{tr("sup.timeline")}</h3>
          <ol className="timeline">
            {b.timeline.map((e, i) => (
              <li key={i}>
                <span className="small">
                  {e.to ? <StatusText status={e.to} /> : e.type}
                  {e.message ? ` · ${e.message}` : ""}
                </span>
                <span className="hint nowrap">{fmt.dateTime(e.at, { weekday: false })}</span>
              </li>
            ))}
          </ol>
        </section>
      )}
    </Card>
  );
}

function StatusText({ status }: { status: NonNullable<IssueDetail["booking"]>["status"] }) {
  const { t } = useLocale();
  return <b>{t(`status.${status}`)}</b>;
}

function Conversation({ d, onSent }: { d: IssueDetail; onSent: () => void }) {
  const tr = useT();
  const fmt = useFmt();
  const act = useAction();
  const [body, setBody] = useState("");
  const send = () => {
    if (!body.trim()) return;
    void act.run(
      () => api.post(`/v1/admin/issues/${d.id}/messages`, { body: body.trim() }),
      () => {
        setBody("");
        onSent();
      },
    );
  };
  return (
    <Card title={tr("sup.conversation")}>
      <div className="messages">
        {d.messages.length === 0 && <span className="muted small">{tr("sup.noMessages")}</span>}
        {d.messages.map((m) => (
          <div key={m.id} className={`msg${m.senderRole === "admin" ? " mine" : ""}`}>
            <div className="meta">
              {m.senderName ?? roleName(tr, m.senderRole)} · {fmt.dateTime(m.createdAt, { weekday: false })}
            </div>
            {m.body}
          </div>
        ))}
      </div>
      <div className="send-box">
        <TextArea
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder={tr("sup.messagePlaceholder")}
          maxLength={2000}
          rows={2}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) send();
          }}
        />
        <button className="btn primary" disabled={act.busy || !body.trim()} onClick={send}>
          {tr("sup.send")}
        </button>
      </div>
      <ErrorText error={act.error} />
    </Card>
  );
}

function roleName(tr: Tr, role: string) {
  const map: Record<string, StringKey> = { customer: "c.customer", partner: "c.partner", admin: "sup.role.admin", system: "sup.role.system" };
  return map[role] ? tr(map[role]!) : role;
}

// ── Dialogs ──────────────────────────────────────────────────────────────────

interface OptionDraft {
  kind: ResolutionOption["kind"];
  amount: string;
  label: string;
}

function OfferDialog({ d, limit, refundable, onClose, onDone }: { d: IssueDetail; limit: number | null; refundable: number; onClose: () => void; onDone: () => void }) {
  const tr = useT();
  const fmt = useFmt();
  const act = useAction();
  const [options, setOptions] = useState<OptionDraft[]>(
    d.offeredResolutions?.length
      ? d.offeredResolutions.map((o) => ({ kind: o.kind, amount: (o.amountFils / 100).toFixed(2), label: o.label }))
      : [
          { kind: "reclean", amount: "0", label: tr("sup.default.reclean") },
          { kind: "refund", amount: "", label: tr("sup.default.refund") },
          { kind: "credit", amount: "", label: tr("sup.default.credit") },
        ],
  );
  const [message, setMessage] = useState("");
  const set = (i: number, patch: Partial<OptionDraft>) => setOptions((os) => os.map((o, j) => (j === i ? { ...o, ...patch } : o)));

  async function submit() {
    const out: { kind: ResolutionOption["kind"]; amountFils: number; label: string }[] = [];
    for (const o of options) {
      const amountFils = o.kind === "reclean" ? 0 : toFils(o.amount);
      if (amountFils == null || amountFils < 0) return act.setError(tr("sup.err.amount"));
      if (o.label.trim().length < 2) return act.setError(tr("sup.err.label"));
      if (o.kind === "refund" && limit != null && amountFils > limit) return act.setError(tr("sup.err.limit", { limit: fmt.money(limit) }));
      if (o.kind === "refund" && amountFils > refundable) return act.setError(tr("sup.err.refundable", { max: fmt.money(refundable) }));
      out.push({ kind: o.kind, amountFils, label: o.label.trim() });
    }
    if (!out.length) return act.setError(tr("sup.err.options"));
    await act.run(() => api.post(`/v1/admin/issues/${d.id}/offer`, { options: out, message: message.trim() || undefined }), onDone);
  }

  return (
    <Modal open title={tr("sup.offerTitle", { ref: d.ref })} onClose={onClose} onSubmit={submit} busy={act.busy} error={act.error} submitLabel={tr("sup.sendOffer")} width={720}>
      <span className="hint">{limit == null ? tr("sup.noLimit") : tr("sup.limit", { limit: fmt.money(limit) })} · {tr("sup.refundable", { amount: fmt.money(refundable) })}</span>
      {options.map((o, i) => (
        <div key={i} className="option-row">
          <Field label={tr("sup.optionKind")}>
            <Select
              value={o.kind}
              onChange={(e) => set(i, { kind: e.target.value as OptionDraft["kind"] })}
              options={(["reclean", "refund", "credit"] as const).map((k) => ({ value: k, label: tr(`sup.kind.${k}`) }))}
            />
          </Field>
          <Field label={tr("c.amountUsd")}>
            <MoneyInput value={o.kind === "reclean" ? "0" : o.amount} onChange={(v) => set(i, { amount: v })} disabled={o.kind === "reclean"} />
          </Field>
          <Field label={tr("sup.optionLabel")}>
            <TextInput value={o.label} onChange={(e) => set(i, { label: e.target.value })} maxLength={120} />
          </Field>
          <button type="button" className="btn ghost small" aria-label={tr("c.delete")} onClick={() => setOptions((os) => os.filter((_, j) => j !== i))}>
            <Icon name="x" size={16} />
          </button>
        </div>
      ))}
      {options.length < 3 && (
        <button type="button" className="btn ghost small" style={{ alignSelf: "flex-start" }} onClick={() => setOptions((os) => [...os, { kind: "credit", amount: "", label: "" }])}>
          + {tr("sup.addOption")}
        </button>
      )}
      <Field label={`${tr("sup.messageToCustomer")} (${tr("c.optional")})`}>
        <TextArea value={message} onChange={(e) => setMessage(e.target.value)} maxLength={1000} />
      </Field>
    </Modal>
  );
}

function ResolveDialog({ d, limit, refundable, onClose, onDone }: { d: IssueDetail; limit: number | null; refundable: number; onClose: () => void; onDone: () => void }) {
  const tr = useT();
  const fmt = useFmt();
  const act = useAction();
  const [outcome, setOutcome] = useState<"none" | "deduct">("none");
  const [deduction, setDeduction] = useState("");
  const [note, setNote] = useState("");
  const [refund, setRefund] = useState("");
  const [credit, setCredit] = useState("");
  const partnerPay = d.booking?.partners[0]?.payoutFils;

  async function submit() {
    const deductionFils = outcome === "deduct" ? toFils(deduction) : 0;
    if (outcome === "deduct" && (!deductionFils || deductionFils <= 0)) return act.setError(tr("sup.err.amount"));
    const refundFils = refund.trim() ? toFils(refund) : 0;
    const creditFils = credit.trim() ? toFils(credit) : 0;
    if (refundFils == null || refundFils < 0 || creditFils == null || creditFils < 0) return act.setError(tr("sup.err.amount"));
    if (refundFils && limit != null && refundFils > limit) return act.setError(tr("sup.err.limit", { limit: fmt.money(limit) }));
    if (refundFils > refundable) return act.setError(tr("sup.err.refundable", { max: fmt.money(refundable) }));
    await act.run(
      () =>
        api.post(`/v1/admin/issues/${d.id}/resolve`, {
          partnerOutcome: d.partner ? outcome : undefined,
          deductionFils: outcome === "deduct" ? deductionFils ?? undefined : undefined,
          note: note.trim() || undefined,
          refundFils: refundFils || undefined,
          creditFils: creditFils || undefined,
        }),
      onDone,
    );
  }

  return (
    <Modal open title={d.isDispute ? tr("sup.resolveDispute") : tr("sup.resolve")} onClose={onClose} onSubmit={submit} busy={act.busy} error={act.error} submitLabel={d.isDispute ? tr("sup.resolveDispute") : tr("sup.resolve")} width={600}>
      {d.isDispute && <Notice tone="info">{tr("sup.resolveDisputeHint")}</Notice>}
      {d.partner && (
        <Field label={tr("sup.partnerOutcome")}>
          <div className="stack gap4">
            <Radio name="outcome" checked={outcome === "deduct"} onChange={() => setOutcome("deduct")} label={tr("sup.outcome.deduct")} />
            <Radio name="outcome" checked={outcome === "none"} onChange={() => setOutcome("none")} label={tr("sup.outcome.none")} />
          </div>
        </Field>
      )}
      {outcome === "deduct" && (
        <Field label={tr("sup.deductionAmount")} hint={partnerPay != null ? tr("sup.partnerPayHint", { amount: fmt.money(partnerPay) }) : undefined}>
          <MoneyInput value={deduction} onChange={setDeduction} />
        </Field>
      )}
      <FormGrid>
        <Field label={`${tr("sup.directRefund")} (${tr("c.optional")})`} hint={`${limit == null ? tr("sup.noLimit") : tr("sup.limit", { limit: fmt.money(limit) })} · ${tr("sup.refundable", { amount: fmt.money(refundable) })}`}>
          <MoneyInput value={refund} onChange={setRefund} disabled={!d.booking} />
        </Field>
        <Field label={`${tr("sup.walletCredit")} (${tr("c.optional")})`}>
          <MoneyInput value={credit} onChange={setCredit} disabled={!d.customer} />
        </Field>
      </FormGrid>
      <Field label={`${tr("sup.resolveNote")} (${tr("c.optional")})`} hint={tr("sup.resolveNoteHint")}>
        <TextArea value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} />
      </Field>
    </Modal>
  );
}
