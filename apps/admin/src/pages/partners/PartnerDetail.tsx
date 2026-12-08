import { Icon } from "../../components/Icon";
import { useState } from "react";
import { Link, useParams } from "react-router";
import type { BankDetails, PartnerDetail } from "../../api/types";
import { api } from "../../auth";
import { Field, MoneyInput, Radio, TextArea, TextInput } from "../../components/Field";
import { Modal } from "../../components/Modal";
import { useNames } from "../../components/pickers";
import { Table, type Column } from "../../components/Table";
import { Avatar, Badge, Card, Empty, ErrorText, Kpi, Loading, Money, Notice, PageHeader, StatusBadge } from "../../components/ui";
import { useAction, useApi, usePermission } from "../../hooks";
import { toFils, useFmt } from "../../format";
import { useT } from "../../strings";
import { OfficeSignup } from "./OfficeSignup";
import { DocBadge } from "./PartnerReview";
import { PartnerStatusBadge, docLabel, tierLabel } from "./shared";
import "../../styles/people.css";

type Job = PartnerDetail["recentJobs"][number];
type Dialog = "strike" | "suspend" | "note" | "adjust" | null;

export function PartnerDetailPage() {
  const { id = "" } = useParams();
  const tr = useT();
  const fmt = useFmt();
  const { can, role } = usePermission();
  const { zone } = useNames();
  const { data: p, loading, error, reload } = useApi<PartnerDetail>(`/v1/admin/partners/${id}`);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [text, setText] = useState("");
  const [kind, setKind] = useState<"bonus" | "deduction">("bonus");
  const [amount, setAmount] = useState("");
  const [bookingRef, setBookingRef] = useState("");
  const [bank, setBank] = useState<BankDetails | null>(null);
  const act = useAction();
  const reveal = useAction();

  if (loading && !p) return <div className="page"><Loading /></div>;
  if (!p) return <div className="page"><ErrorText error={error} onRetry={() => void reload()} /></div>;

  const canApprove = can("partners.approve");
  const canMoney = can("payouts.record");
  const canBank = role === "finance" || role === "super_admin";
  const suspended = p.status === "suspended";
  const s = p.stats;

  function open(d: Dialog) {
    setText("");
    setAmount("");
    setBookingRef("");
    setKind("bonus");
    act.setError(null);
    setDialog(d);
  }

  async function submit() {
    const base = `/v1/admin/partners/${id}`;
    let call: () => Promise<unknown>;
    if (dialog === "strike") call = () => api.post(`${base}/strikes`, { reason: text.trim() });
    else if (dialog === "suspend") call = () => api.post(`${base}/suspend`, { suspended: !suspended, reason: text.trim() || undefined });
    else if (dialog === "note") call = () => api.post(`${base}/notes`, { body: text.trim() });
    else if (dialog === "adjust") {
      const fils = toFils(amount);
      if (!fils || fils <= 0) {
        act.setError(tr("pt.adj.amountInvalid"));
        return;
      }
      const job = bookingRef.trim() ? p!.recentJobs.find((j) => j.ref.toLowerCase() === bookingRef.trim().toLowerCase()) : undefined;
      call = () => api.post(`${base}/adjustments`, { kind, amountFils: fils, reason: text.trim(), bookingId: kind === "deduction" ? job?.bookingId : undefined });
    } else return;
    await act.run(call, async () => {
      setDialog(null);
      await reload();
    });
  }

  const jobCols: Column<Job>[] = [
    { key: "ref", header: tr("c.booking"), render: (j) => <Link to={`/bookings/${j.bookingId}`}>#{j.ref}</Link> },
    { key: "date", header: tr("c.date"), render: (j) => fmt.dateTime(j.startAt) },
    { key: "dur", header: tr("pt.col.duration"), render: (j) => tr("c.hours", { n: j.durationMin / 60 }) },
    { key: "area", header: tr("c.area"), render: (j) => j.area || "—" },
    { key: "rating", header: tr("pt.col.rating"), render: (j) => (j.stars ? <span className="row gap4">{j.stars}<Icon name="star" size={13} /></span> : "—") },
    { key: "status", header: tr("c.status"), render: (j) => (j.active ? <StatusBadge status={j.status} /> : <Badge>{tr("pt.reassigned")}</Badge>) },
    { key: "payout", header: tr("pt.col.payout"), align: "right", render: (j) => <Money fils={j.payoutFils} /> },
  ];

  const dialogTitle = dialog === "strike" ? tr("pt.addStrike") : dialog === "suspend" ? (suspended ? tr("pt.unsuspend") : tr("pt.suspend")) : dialog === "note" ? tr("c.addNote") : tr("pt.adj.title");
  const needText = dialog === "strike" || dialog === "note" || dialog === "adjust";

  return (
    <div className="page">
      <PageHeader
        back={{ to: "/partners", label: tr("pt.title") }}
        title={
          <span className="row gap12">
            <Avatar name={p.name} size={44} />
            <span>{p.name ?? p.code}</span>
          </span>
        }
        subtitle={
          <span className="row wrap gap8">
            <PartnerStatusBadge status={p.status ?? "active"} application={p.applicationStatus} online={p.online} />
            <Badge tone="brand">{tierLabel(tr, p.tier)}</Badge>
            <span>{p.code}</span>
            {p.phone && <span>· {fmt.phone(p.phone)}</span>}
            {p.profile.skills.length > 0 && <span>· {p.profile.skills.join(", ")}</span>}
            {p.profile.zoneIds.length > 0 && <span>· {p.profile.zoneIds.map((z) => zone(z)).join(", ")}</span>}
          </span>
        }
        actions={
          <>
            {p.applicationStatus === "submitted" && <Link className="btn primary small" to={`/partners/${id}/review`}>{tr("pt.reviewApplication")}</Link>}
            <Link className="btn secondary small" to={`/bookings?partnerId=${id}`}>{tr("pt.allBookings")}</Link>
            {canApprove && <button className="btn secondary small" onClick={() => open("strike")}>{tr("pt.addStrike")}</button>}
            {canMoney && <button className="btn secondary small" onClick={() => open("adjust")}>{tr("pt.adj.title")}</button>}
            {canApprove && (
              <button className={`btn small ${suspended ? "primary" : "secondary danger"}`} onClick={() => open("suspend")}>
                {suspended ? tr("pt.unsuspend") : tr("pt.suspend")}
              </button>
            )}
          </>
        }
      />

      <section className="grid kpis">
        <Kpi label={tr("pt.kpi.jobs")} value={fmt.num(s?.jobsDone ?? 0)} />
        <Kpi label={tr("pt.kpi.rating")} value={s?.rating != null ? <span className="row gap4">{s.rating}<Icon name="star" size={13} /></span> : "—"} hint={s ? tr("pt.kpi.ratings", { n: s.ratingCount }) : undefined} />
        <Kpi label={tr("pt.kpi.onTime")} value={fmt.pct(s?.onTimePct ?? 100)} tone={(s?.onTimePct ?? 100) < 90 ? "warn" : "muted"} />
        <Kpi label={tr("pt.kpi.acceptance")} value={fmt.pct(s?.acceptancePct ?? 100)} />
        <Kpi label={tr("pt.kpi.earnedMonth")} value={fmt.money(p.earnedThisMonthFils)} />
        <Kpi label={tr("pt.kpi.strikes")} value={s?.strikes90d ?? 0} tone={(s?.strikes90d ?? 0) > 0 ? "bad" : "muted"} hint={s ? tr("pt.kpi.score", { n: s.score }) : undefined} />
        <Kpi label={tr("pt.kpi.balance")} value={fmt.money(p.balanceFils)} hint={p.cashHeldFils ? tr("pt.kpi.cashHeld", { amount: fmt.money(p.cashHeldFils) }) : undefined} tone={p.cashHeldFils ? "warn" : "muted"} />
      </section>

      {canApprove && p.applicationStatus !== "approved" && <OfficeSignup partner={p} onChange={reload} />}

      <div className="split">
        <Card title={tr("pt.recentJobs")} pad={false}>
          <Table columns={jobCols} rows={p.recentJobs} rowKey={(j) => `${j.bookingId}-${j.active}`} empty={<Empty title={tr("pt.noJobs")} />} />
        </Card>

        <div className="stack">
          <Card title={tr("pt.documents")}>
            {p.documents.length === 0 ? (
              <p className="muted small">{tr("pt.review.noDocs")}</p>
            ) : (
              <div className="list">
                {p.documents.map((d) => (
                  <div key={d.id} className="list-item">
                    <div className="grow">
                      <a href={d.url} target="_blank" rel="noreferrer" className="strong">{docLabel(tr, d.type)}</a>
                      <div className="hint">{d.expiresOn ? tr("pt.expiresOn", { date: fmt.plainDate(d.expiresOn) }) : tr("pt.noExpiry")}</div>
                    </div>
                    <DocBadge d={d} />
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card title={tr("pt.bank")}>
            {p.bank ? (
              <div className="stack gap8">
                <div>
                  <div className="strong">{p.bank.bankName ?? "—"}</div>
                  <div className="small">{p.bank.holderName}</div>
                  {bank ? (
                    <div className="mono">
                      <div>{tr("pt.routingNumber")}: {bank.routingNumber}</div>
                      <div>{tr("pt.accountNumber")}: {bank.accountNumber}</div>
                    </div>
                  ) : (
                    <div className="mono">•••• {p.bank.last4}</div>
                  )}
                </div>
                {canBank && !bank && (
                  <button className="btn secondary small" disabled={reveal.busy} onClick={() => void reveal.run(() => api.get<BankDetails>(`/v1/admin/partners/${id}/bank`), (r) => setBank(r))}>
                    {tr("pt.revealBank")}
                  </button>
                )}
                {bank && <p className="hint">{tr("pt.bankLogged")}</p>}
                <ErrorText error={reveal.error} />
              </div>
            ) : (
              <p className="muted small">{tr("pt.noBank")}</p>
            )}
          </Card>

          <Card title={tr("pt.strikesNotes")} actions={<button className="btn ghost small" onClick={() => open("note")}>+ {tr("c.addNote")}</button>}>
            {p.strikes.length === 0 && p.notes.length === 0 && <p className="muted small">{tr("pt.noStrikesNotes")}</p>}
            <div className="list">
              {p.strikes.map((st) => (
                <div key={st.id} className="list-item">
                  <Badge tone="bad">{tr("pt.strike")}</Badge>
                  <div className="grow">
                    <div>{st.reason}</div>
                    <div className="hint">{fmt.date(st.createdAt)}</div>
                  </div>
                </div>
              ))}
              {p.notes.map((n) => (
                <div key={n.id} className="list-item">
                  <Badge>{tr("c.note")}</Badge>
                  <div className="grow">
                    <div className="prewrap">{n.body}</div>
                    <div className="hint">{fmt.dateTime(n.createdAt)}</div>
                  </div>
                </div>
              ))}
            </div>
          </Card>
        </div>
      </div>

      <Modal
        open={dialog != null}
        title={dialogTitle}
        onClose={() => setDialog(null)}
        onSubmit={submit}
        busy={act.busy}
        error={act.error}
        danger={dialog === "suspend" && !suspended}
        submitLabel={dialog === "suspend" ? (suspended ? tr("pt.unsuspend") : tr("pt.suspend")) : undefined}
        submitDisabled={needText && text.trim().length < (dialog === "note" ? 1 : 3)}
      >
        {dialog === "suspend" && <Notice tone={suspended ? "info" : "warn"}>{suspended ? tr("pt.unsuspendText") : tr("pt.suspendText")}</Notice>}
        {dialog === "adjust" && (
          <>
            <div className="row gap16">
              <Radio name="adj" checked={kind === "bonus"} onChange={() => setKind("bonus")} label={tr("pt.adj.bonus")} />
              <Radio name="adj" checked={kind === "deduction"} onChange={() => setKind("deduction")} label={tr("pt.adj.deduction")} />
            </div>
            <Field label={tr("c.amountUsd")}>
              <MoneyInput value={amount} onChange={setAmount} required />
            </Field>
            {kind === "deduction" && (
              <Field label={tr("pt.adj.booking")} hint={tr("pt.adj.bookingHint")}>
                <TextInput value={bookingRef} placeholder="PC-20117" onChange={(e) => setBookingRef(e.target.value)} />
              </Field>
            )}
          </>
        )}
        <Field label={dialog === "note" ? tr("c.note") : tr("c.reason")} hint={dialog === "suspend" ? tr("c.optional") : undefined}>
          <TextArea value={text} maxLength={dialog === "note" ? 1000 : 300} onChange={(e) => setText(e.target.value)} />
        </Field>
      </Modal>
    </div>
  );
}
