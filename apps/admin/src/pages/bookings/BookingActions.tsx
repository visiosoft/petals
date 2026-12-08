import { Icon } from "../../components/Icon";
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router";
import { REFUND_LIMIT_FILS, nextStatuses, type JobStatus } from "@petals/shared";
import { api } from "../../auth";
import type { BookingDetail, Candidate } from "../../api/types";
import { Modal } from "../../components/Modal";
import { Checkbox, Field, FormGrid, MoneyInput, Radio, Select, TextArea, TextInput } from "../../components/Field";
import { FileUpload } from "../../components/FileUpload";
import { Badge, ErrorText, Money, Notice } from "../../components/ui";
import { Table, type Column } from "../../components/Table";
import { useAction, useApi, usePermission } from "../../hooks";
import { localIso, localParts, filsToInput, toFils, useFmt } from "../../format";
import { useLocale } from "../../locale";
import { useT } from "../../strings";

export type ActionKind = "assign" | "reassign" | "unassign" | "broadcast" | "reschedule" | "cancel" | "refund" | "markPaid" | "paymentLink" | "status" | "note";

interface Props {
  booking: BookingDetail;
  onClose: () => void;
  /** Called after a successful change with the fresh booking, if the endpoint returned it. */
  onDone: (b?: BookingDetail) => void;
}

/** Ranked partners for a booking with an Assign button per row. */
function CandidateTable({ bookingId, onPick, busy, pickLabel }: { bookingId: string; onPick: (c: Candidate) => void; busy: boolean; pickLabel: string }) {
  const tr = useT();
  const fmt = useFmt();
  const { data, loading, error, reload } = useApi<Candidate[]>(`/v1/admin/bookings/${bookingId}/candidates`);
  const cols: Column<Candidate>[] = [
    { key: "rank", header: "#", render: (_c, i) => i + 1, width: 32 },
    {
      key: "name",
      header: tr("c.partner"),
      render: (c) => (
        <div>
          <Link to={`/partners/${c.partnerId}`} target="_blank" className="strong">
            {c.name ?? "—"}
          </Link>
          <div className="hint">
            {tr(`tier.${c.tier}` as "tier.gold")} · {tr("bk.jobsCount", { n: c.jobsDone })}
          </div>
        </div>
      ),
    },
    { key: "score", header: tr("bk.cand.score"), render: (c) => <b>{c.score}</b> },
    { key: "dist", header: tr("bk.cand.distance"), render: (c) => (c.distanceKm == null ? "—" : tr("bk.cand.mi", { mi: fmt.miles(c.distanceKm), min: c.etaMin! })) },
    { key: "rating", header: tr("bk.cand.rating"), render: (c) => (c.rating != null ? <span className="row gap4">{c.rating}<Icon name="star" size={13} /></span> : "—") },
    { key: "day", header: tr("bk.cand.jobsThatDay"), render: (c) => c.jobsThatDay, align: "center" },
    {
      key: "flags",
      header: "",
      render: (c) => (
        <div className="row gap4">
          {c.online && <Badge tone="ok">{tr("bk.cand.online")}</Badge>}
          {c.favourite && <Badge tone="brand">{tr("bk.cand.favourite")}</Badge>}
          {c.declined && <Badge tone="bad">{tr("bk.cand.declined")}</Badge>}
        </div>
      ),
    },
    {
      key: "act",
      header: "",
      align: "right",
      render: (c) => (
        <button type="button" className="btn primary small" disabled={busy} onClick={() => onPick(c)}>
          {pickLabel}
        </button>
      ),
    },
  ];
  return (
    <>
      <ErrorText error={error} onRetry={() => void reload()} />
      <Table columns={cols} rows={data} loading={loading} rowKey={(c) => c.partnerId} maxHeight={380} compact empty={<p className="muted small">{tr("bk.cand.none")}</p>} />
    </>
  );
}

export function BookingActionDialog({ kind, ...props }: Props & { kind: ActionKind }) {
  switch (kind) {
    case "assign":
      return <AssignDialog {...props} />;
    case "reassign":
      return <ReassignDialog {...props} />;
    case "broadcast":
      return <BroadcastDialog {...props} />;
    case "reschedule":
      return <RescheduleDialog {...props} />;
    case "cancel":
      return <CancelDialog {...props} />;
    case "refund":
      return <RefundDialog {...props} />;
    case "markPaid":
      return <MarkPaidDialog {...props} />;
    case "paymentLink":
      return <PaymentLinkDialog {...props} />;
    case "status":
      return <StatusDialog {...props} />;
    case "note":
      return <NoteDialog {...props} />;
    case "unassign":
      return null;
  }
}

function AssignDialog({ booking, onClose, onDone }: Props) {
  const tr = useT();
  const act = useAction();
  const open = booking.cleaners - booking.partners.length;
  return (
    <Modal open title={tr("bk.assign.title", { ref: booking.ref })} onClose={onClose} width={860} error={act.error} footer={<button className="btn ghost" onClick={onClose}>{tr("c.close")}</button>}>
      <p className="muted">{tr("bk.assign.slots", { open: Math.max(0, open), total: booking.cleaners })}</p>
      <CandidateTable
        bookingId={booking.id}
        busy={act.busy}
        pickLabel={tr("bk.assign.do")}
        onPick={(c) => void act.run(() => api.post<BookingDetail>(`/v1/admin/bookings/${booking.id}/assign`, { partnerId: c.partnerId }), (b) => onDone(b))}
      />
    </Modal>
  );
}

/** Replace one assigned partner: unassign (with a reason) then assign the chosen one. */
function ReassignDialog({ booking, onClose, onDone }: Props) {
  const tr = useT();
  const act = useAction();
  const [replace, setReplace] = useState(booking.partners[0]?.id ?? "");
  const [reason, setReason] = useState("");
  const ready = !!replace && reason.trim().length >= 3;
  return (
    <Modal open title={tr("bk.reassign.title", { ref: booking.ref })} onClose={onClose} width={860} error={act.error} footer={<button className="btn ghost" onClick={onClose}>{tr("c.close")}</button>}>
      <FormGrid cols={2}>
        <Field label={tr("bk.reassign.replace")}>
          <Select value={replace} onChange={(e) => setReplace(e.target.value)} options={booking.partners.map((p) => ({ value: p.id, label: p.name ?? p.id }))} />
        </Field>
        <Field label={tr("c.reason")} hint={tr("bk.reasonHint")}>
          <TextInput value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} />
        </Field>
      </FormGrid>
      {!ready && <Notice tone="info">{tr("bk.reassign.needReason")}</Notice>}
      <CandidateTable
        bookingId={booking.id}
        busy={act.busy || !ready}
        pickLabel={tr("bk.reassign.do")}
        onPick={(c) =>
          void act.run(async () => {
            await api.post(`/v1/admin/bookings/${booking.id}/unassign`, { partnerId: replace, reason: reason.trim() });
            return api.post<BookingDetail>(`/v1/admin/bookings/${booking.id}/assign`, { partnerId: c.partnerId });
          }, (b) => onDone(b))
        }
      />
    </Modal>
  );
}

/** Remove one partner from the booking (needs a reason). */
export function UnassignDialog({ booking, partnerId, onClose, onDone }: Props & { partnerId: string }) {
  const tr = useT();
  const act = useAction();
  const [reason, setReason] = useState("");
  const name = booking.partners.find((p) => p.id === partnerId)?.name ?? "";
  return (
    <Modal
      open
      title={tr("bk.unassign.title", { name })}
      onClose={onClose}
      error={act.error}
      busy={act.busy}
      danger
      submitLabel={tr("bk.unassign.do")}
      submitDisabled={reason.trim().length < 3}
      onSubmit={() => act.run(() => api.post<BookingDetail>(`/v1/admin/bookings/${booking.id}/unassign`, { partnerId, reason: reason.trim() }), (b) => onDone(b))}
    >
      <p className="muted">{tr("bk.unassign.body")}</p>
      <Field label={tr("c.reason")} hint={tr("bk.reasonHint")}>
        <TextArea value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} required />
      </Field>
    </Modal>
  );
}

function BroadcastDialog({ booking, onClose, onDone }: Props) {
  const tr = useT();
  const act = useAction();
  const [offered, setOffered] = useState<number | null>(null);
  return (
    <Modal
      open
      title={tr("bk.broadcast.title")}
      onClose={offered != null ? () => onDone() : onClose}
      error={act.error}
      busy={act.busy}
      submitLabel={tr("bk.broadcast.do")}
      onSubmit={offered == null ? () => act.run(() => api.post<{ offered: number }>(`/v1/admin/bookings/${booking.id}/broadcast`), (r) => setOffered(r.offered)) : undefined}
      footer={offered != null ? <button className="btn primary" onClick={() => onDone()}>{tr("c.close")}</button> : undefined}
    >
      {offered == null ? <p>{tr("bk.broadcast.body", { ref: booking.ref })}</p> : <Notice tone={offered ? "ok" : "warn"}>{tr("bk.broadcast.result", { n: offered })}</Notice>}
    </Modal>
  );
}

function RescheduleDialog({ booking, onClose, onDone }: Props) {
  const tr = useT();
  const fmt = useFmt();
  const act = useAction();
  const start = localParts(booking.startAt);
  const [date, setDate] = useState(start.date);
  const [time, setTime] = useState(start.time);
  return (
    <Modal
      open
      title={tr("bk.reschedule.title", { ref: booking.ref })}
      onClose={onClose}
      error={act.error}
      busy={act.busy}
      submitLabel={tr("bk.reschedule.do")}
      submitDisabled={!date || !time}
      onSubmit={() => act.run(() => api.post<BookingDetail>(`/v1/admin/bookings/${booking.id}/reschedule`, { startAt: localIso(date, time) }), (b) => onDone(b))}
    >
      <p className="muted">{tr("bk.reschedule.current", { when: fmt.dateTime(booking.startAt, { year: true }) })}</p>
      <FormGrid cols={2}>
        <Field label={tr("c.date")}>
          <input type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} required />
        </Field>
        <Field label={tr("bk.startTime")} hint={tr("bk.localTime")}>
          <input type="time" className="input" step={1800} value={time} onChange={(e) => setTime(e.target.value)} required />
        </Field>
      </FormGrid>
      <p className="hint">{tr("bk.reschedule.hint")}</p>
    </Modal>
  );
}

function CancelDialog({ booking, onClose, onDone }: Props) {
  const tr = useT();
  const act = useAction();
  const q = booking.cancelQuote;
  const [reason, setReason] = useState("");
  const [waive, setWaive] = useState(false);
  const [result, setResult] = useState<{ feeFils: number; refundFils: number } | null>(null);
  const fee = waive ? 0 : q.feeFils;
  const refund = booking.paidFils - booking.refundedFils - fee;

  if (result)
    return (
      <Modal open title={tr("bk.cancel.doneTitle")} onClose={() => onDone()} footer={<button className="btn primary" onClick={() => onDone()}>{tr("c.close")}</button>}>
        <Notice tone="ok">{tr("bk.cancel.done")}</Notice>
        <div className="price-lines">
          <div className="line">
            <span>{tr("bk.cancel.fee")}</span>
            <Money fils={result.feeFils} />
          </div>
          <div className="line">
            <span>{tr("bk.cancel.refund")}</span>
            <Money fils={result.refundFils} />
          </div>
        </div>
      </Modal>
    );

  return (
    <Modal
      open
      title={tr("bk.cancel.title", { ref: booking.ref })}
      onClose={onClose}
      error={act.error}
      busy={act.busy}
      danger
      submitLabel={tr("bk.cancel.do")}
      submitDisabled={reason.trim().length < 3}
      onSubmit={() => act.run(() => api.post<{ feeFils: number; refundFils: number }>(`/v1/admin/bookings/${booking.id}/cancel`, { reason: reason.trim(), waiveFee: waive }), (r) => setResult(r))}
    >
      <Notice tone={q.feeFils ? "warn" : "info"}>{tr(`bk.cancel.rule.${q.rule}` as "bk.cancel.rule.free", { hours: Math.max(0, Math.round(q.hoursBefore)) })}</Notice>
      <div className="price-lines">
        <div className="line">
          <span>{tr("bk.cancel.paid")}</span>
          <Money fils={booking.paidFils - booking.refundedFils} />
        </div>
        <div className="line">
          <span>{tr("bk.cancel.fee")}</span>
          <Money fils={fee} />
        </div>
        <div className="line total">
          <span>{tr("bk.cancel.refund")}</span>
          <Money fils={Math.max(0, refund)} />
        </div>
      </div>
      {q.feeFils > 0 && <Checkbox checked={waive} onChange={setWaive} label={tr("bk.cancel.waive")} />}
      <Field label={tr("c.reason")} hint={tr("bk.reasonHint")}>
        <TextArea value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} required />
      </Field>
    </Modal>
  );
}

function RefundDialog({ booking, onClose, onDone }: Props) {
  const tr = useT();
  const fmt = useFmt();
  const act = useAction();
  const { role } = usePermission();
  const limit = REFUND_LIMIT_FILS[role];
  const refundable = booking.paidFils - booking.refundedFils;
  const max = limit == null ? refundable : Math.min(limit, refundable);
  const [amount, setAmount] = useState(filsToInput(max));
  const [reason, setReason] = useState("");
  const [dest, setDest] = useState<"original" | "wallet">("original");
  const fils = toFils(amount);
  const tooMuch = fils != null && fils > max;
  return (
    <Modal
      open
      title={tr("bk.refund.title", { ref: booking.ref })}
      onClose={onClose}
      error={act.error}
      busy={act.busy}
      submitLabel={fils ? tr("bk.refund.do", { amount: fmt.money(fils) }) : tr("bk.refund.doPlain")}
      submitDisabled={!fils || fils <= 0 || tooMuch || reason.trim().length < 3}
      onSubmit={() => act.run(() => api.post(`/v1/admin/bookings/${booking.id}/refund`, { amountFils: fils, reason: reason.trim(), destination: dest }), () => onDone())}
    >
      <div className="price-lines">
        <div className="line">
          <span>{tr("bk.refund.refundable")}</span>
          <Money fils={refundable} />
        </div>
        <div className="line">
          <span>{tr("bk.refund.yourLimit")}</span>
          <span>{limit == null ? tr("bk.refund.noLimit") : fmt.money(limit)}</span>
        </div>
      </div>
      <Field label={tr("c.amountUsd")} hint={tooMuch ? tr("bk.refund.overMax", { max: fmt.money(max) }) : undefined}>
        <MoneyInput value={amount} onChange={setAmount} required />
      </Field>
      <div className="stack gap4">
        <span className="label">{tr("bk.refund.destination")}</span>
        <Radio name="dest" checked={dest === "original"} onChange={() => setDest("original")} label={tr("bk.refund.original")} />
        <Radio name="dest" checked={dest === "wallet"} onChange={() => setDest("wallet")} label={tr("bk.refund.wallet")} />
      </div>
      <Field label={tr("c.reason")} hint={tr("bk.reasonHint")}>
        <TextArea value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} required />
      </Field>
    </Modal>
  );
}

/** What is still owed on the booking price. Money paid for extra charges doesn't count; extras on a business account are invoiced separately. */
export function priceDueFils(b: BookingDetail) {
  const paidExtras = b.extraCharges.filter((e) => e.status === "paid" && !e.onAccount).reduce((sum, e) => sum + e.amountFils + e.vatFils, 0);
  return b.totalFils - b.paidFils + paidExtras;
}

function MarkPaidDialog({ booking, onClose, onDone }: Props) {
  const tr = useT();
  const act = useAction();
  const due = Math.max(0, priceDueFils(booking));
  const [method, setMethod] = useState<"cash" | "bank_transfer" | "invoice">(booking.paymentMethod === "invoice" ? "invoice" : booking.paymentMethod === "bank_transfer" ? "bank_transfer" : "cash");
  const [amount, setAmount] = useState(filsToInput(due));
  const [reference, setReference] = useState("");
  const [proofKey, setProofKey] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [collectedBy, setCollectedBy] = useState("");
  const fils = toFils(amount);
  const needsRef = method === "bank_transfer" && !reference.trim();
  return (
    <Modal
      open
      title={tr("bk.markPaid.title", { ref: booking.ref })}
      onClose={onClose}
      error={act.error}
      busy={act.busy}
      submitLabel={tr("bk.markPaid.do")}
      submitDisabled={!fils || fils <= 0 || needsRef}
      onSubmit={() =>
        act.run(
          () =>
            api.post<BookingDetail>(`/v1/admin/bookings/${booking.id}/mark-paid`, {
              method,
              amountFils: fils,
              reference: reference.trim() || undefined,
              proofKey: proofKey ?? undefined,
              note: note.trim() || undefined,
              collectedByPartnerId: method === "cash" && collectedBy ? collectedBy : undefined,
            }),
          (b) => onDone(b),
        )
      }
    >
      <div className="price-lines">
        <div className="line">
          <span>{tr("bk.markPaid.due")}</span>
          <Money fils={due} />
        </div>
      </div>
      <FormGrid cols={2}>
        <Field label={tr("c.method")}>
          <Select
            value={method}
            onChange={(e) => setMethod(e.target.value as typeof method)}
            options={(["cash", "bank_transfer", "invoice"] as const).map((m) => ({ value: m, label: tr(`pay.${m}`) }))}
          />
        </Field>
        <Field label={tr("c.amountUsd")}>
          <MoneyInput value={amount} onChange={setAmount} required />
        </Field>
        <Field label={tr("c.reference")} hint={method === "bank_transfer" ? tr("bk.markPaid.refRequired") : tr("c.optional")}>
          <TextInput value={reference} onChange={(e) => setReference(e.target.value)} maxLength={100} />
        </Field>
        {method === "cash" && booking.partners.length > 0 && (
          <Field label={tr("bk.markPaid.collectedBy")} hint={tr("bk.markPaid.collectedHint")}>
            <Select value={collectedBy} onChange={(e) => setCollectedBy(e.target.value)} placeholder={tr("bk.markPaid.collectedOffice")} options={booking.partners.map((p) => ({ value: p.id, label: p.name ?? p.id }))} />
          </Field>
        )}
      </FormGrid>
      <Field label={tr("bk.markPaid.proof")}>
        <FileUpload purpose="proof" value={proofKey} onChange={setProofKey} />
      </Field>
      <Field label={tr("c.note")}>
        <TextArea value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} />
      </Field>
      <p className="hint">{tr("bk.markPaid.audit")}</p>
    </Modal>
  );
}

function PaymentLinkDialog({ booking, onClose, onDone }: Props) {
  const tr = useT();
  const fmt = useFmt();
  const act = useAction();
  const [url, setUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  return (
    <Modal
      open
      title={tr("bk.link.title")}
      onClose={url ? () => onDone() : onClose}
      error={act.error}
      busy={act.busy}
      submitLabel={tr("bk.link.do")}
      onSubmit={url ? undefined : () => act.run(() => api.post<{ checkoutUrl: string }>(`/v1/admin/bookings/${booking.id}/payment-link`), (r) => setUrl(r.checkoutUrl))}
      footer={url ? <button className="btn primary" onClick={() => onDone()}>{tr("c.close")}</button> : undefined}
    >
      {!url && <p>{tr("bk.link.body", { phone: fmt.phone(booking.customer?.phone) })}</p>}
      {url && (
        <>
          <Notice tone="ok">{tr("bk.link.sent")}</Notice>
          <div className="secret-box small">{url}</div>
          <button
            type="button"
            className="btn secondary small"
            onClick={() => {
              void navigator.clipboard?.writeText(url).then(() => setCopied(true));
            }}
          >
            {copied ? tr("c.copied") : tr("c.copy")}
          </button>
        </>
      )}
    </Modal>
  );
}

function StatusDialog({ booking, onClose, onDone }: Props) {
  const tr = useT();
  const { t } = useLocale();
  const act = useAction();
  const options = useMemo(() => nextStatuses(booking.status, "admin").filter((s) => s !== "cancelled"), [booking.status]);
  const [to, setTo] = useState<JobStatus | "">(options[0] ?? "");
  const [reason, setReason] = useState("");
  useEffect(() => setTo(options[0] ?? ""), [options]);
  return (
    <Modal
      open
      title={tr("bk.status.title")}
      onClose={onClose}
      error={act.error}
      busy={act.busy}
      submitLabel={tr("bk.status.do")}
      submitDisabled={!to || reason.trim().length < 3}
      onSubmit={() => act.run(() => api.post<BookingDetail>(`/v1/admin/bookings/${booking.id}/status`, { to, reason: reason.trim() }), (b) => onDone(b))}
    >
      {options.length === 0 ? (
        <Notice tone="info">{tr("bk.status.none")}</Notice>
      ) : (
        <>
          <p className="muted">{tr("bk.status.from", { status: t(`status.${booking.status}`) })}</p>
          <Field label={tr("bk.status.to")}>
            <Select value={to} onChange={(e) => setTo(e.target.value as JobStatus)} options={options.map((s) => ({ value: s, label: t(`status.${s}`) }))} />
          </Field>
          <Field label={tr("c.reason")} hint={tr("bk.reasonHint")}>
            <TextArea value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} required />
          </Field>
          <p className="hint">{tr("bk.status.hint")}</p>
        </>
      )}
    </Modal>
  );
}

function NoteDialog({ booking, onClose, onDone }: Props) {
  const tr = useT();
  const act = useAction();
  const [body, setBody] = useState("");
  return (
    <Modal
      open
      title={tr("bk.note.title", { ref: booking.ref })}
      onClose={onClose}
      error={act.error}
      busy={act.busy}
      submitLabel={tr("c.addNote")}
      submitDisabled={!body.trim()}
      onSubmit={() => act.run(() => api.post(`/v1/admin/bookings/${booking.id}/notes`, { body: body.trim() }), () => onDone())}
    >
      <Field label={tr("c.note")} hint={tr("bk.note.hint")}>
        <TextArea value={body} onChange={(e) => setBody(e.target.value)} maxLength={1000} rows={4} required />
      </Field>
    </Modal>
  );
}
