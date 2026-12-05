import { useState } from "react";
import { Link } from "react-router";
import { api } from "../auth";
import type { Affiliate, AffiliateDetail, AffiliatePayoutMethod } from "../api/types";
import { Checkbox, Field, FormGrid, MoneyInput, Radio, Select, TextArea, TextInput } from "../components/Field";
import { Icon } from "../components/Icon";
import { Modal } from "../components/Modal";
import { Table, type Column } from "../components/Table";
import { Badge, Card, ErrorText, Kpi, Loading, Notice, PageHeader } from "../components/ui";
import { bpsToPct, filsToInput, pctToBps, toFils, useFmt } from "../format";
import { useAction, useApi, usePermission } from "../hooks";
import { useT, type StringKey } from "../strings";
import "../styles/config.css";

/** Links built on a local address work only on this network. */
const isLocalLink = (link: string) => /\/\/(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(link);

function useOffers() {
  const tr = useT();
  const fmt = useFmt();
  return {
    customerGets: (a: Affiliate) => {
      if (a.discountType === "percent") return a.discountBps ? tr("aff.pctOff", { pct: bpsToPct(a.discountBps) }) : tr("aff.noDiscount");
      return a.discountFils ? tr("aff.amountOff", { amount: fmt.money(a.discountFils) }) : tr("aff.noDiscount");
    },
    theyEarn: (a: Affiliate) =>
      a.commissionType === "percent" ? tr("aff.earnPct", { pct: bpsToPct(a.commissionBps ?? 0) }) : tr("aff.earnFixed", { amount: fmt.money(a.commissionFils ?? 0) }),
  };
}

function CopyLink({ link }: { link: string }) {
  const tr = useT();
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className="btn secondary xs"
      onClick={() => {
        void navigator.clipboard.writeText(link).then(() => {
          setCopied(true);
          window.setTimeout(() => setCopied(false), 2000);
        });
      }}
    >
      <Icon name="link" size={14} />
      {copied ? tr("c.copied") : tr("aff.copyLink")}
    </button>
  );
}

export function AffiliatesPage() {
  const tr = useT();
  const fmt = useFmt();
  const { can } = usePermission();
  const canEdit = can("pricing.edit");
  const offers = useOffers();
  const list = useApi<Affiliate[]>("/v1/admin/affiliates");
  const [editing, setEditing] = useState<Affiliate | "new" | null>(null);
  const [viewing, setViewing] = useState<string | null>(null);

  const rows = list.data ?? [];
  const sum = (pick: (a: Affiliate) => number) => rows.reduce((s, a) => s + pick(a), 0);

  const cols: Column<Affiliate>[] = [
    {
      key: "name",
      header: tr("aff.col.name"),
      wrap: true,
      render: (a) => (
        <div>
          <div className="strong">{a.name}</div>
          <div className="muted small">{a.phone ?? a.email ?? ""}</div>
          {!a.active && <Badge>{tr("c.inactive")}</Badge>}
        </div>
      ),
    },
    {
      key: "code",
      header: tr("aff.col.code"),
      render: (a) => (
        <div className="stack gap8">
          <span className="mono strong">{a.code}</span>
          <span onClick={(e) => e.stopPropagation()}>
            <CopyLink link={a.link} />
          </span>
        </div>
      ),
    },
    {
      key: "gets",
      header: tr("aff.col.customerGets"),
      wrap: true,
      render: (a) => (
        <div className="small">
          <div>{offers.customerGets(a)}</div>
          <div className="muted">{a.newCustomersOnly ? tr("aff.newOnly") : tr("aff.anyCustomer")}</div>
        </div>
      ),
    },
    {
      key: "earn",
      header: tr("aff.col.theyEarn"),
      wrap: true,
      render: (a) => (
        <div className="small">
          <div>{offers.theyEarn(a)}</div>
          <div className="muted">{a.everyBooking ? tr("aff.everyBooking") : tr("aff.firstOnly")}</div>
        </div>
      ),
    },
    { key: "visits", header: tr("aff.col.visits"), align: "right", render: (a) => fmt.num(a.linkVisits) },
    { key: "bookings", header: tr("aff.col.bookings"), align: "right", render: (a) => fmt.num(a.bookings) },
    { key: "owed", header: tr("aff.col.owed"), align: "right", render: (a) => <span className="strong">{fmt.money(a.owedFils)}</span> },
    {
      key: "actions",
      header: "",
      align: "right",
      render: (a) => (
        <div className="row gap8" onClick={(e) => e.stopPropagation()}>
          <button className="btn ghost xs" onClick={() => setViewing(a.id)}>{tr("c.view")}</button>
          {canEdit && <button className="btn ghost xs" onClick={() => setEditing(a)}>{tr("c.edit")}</button>}
        </div>
      ),
    },
  ];

  return (
    <div className="page">
      <PageHeader
        title={tr("aff.title")}
        subtitle={tr("aff.subtitle")}
        actions={
          canEdit && (
            <button className="btn primary" onClick={() => setEditing("new")}>
              <Icon name="plus" size={16} />{tr("aff.add")}
            </button>
          )
        }
      />
      <Notice>{tr("aff.recordOnly")}</Notice>
      {rows.some((a) => isLocalLink(a.link)) && <Notice tone="warn">{tr("aff.localLink")}</Notice>}

      <div className="grid kpis">
        <Kpi label={tr("aff.kpi.active")} value={fmt.num(rows.filter((a) => a.active).length)} />
        <Kpi label={tr("aff.kpi.bookings")} value={fmt.num(sum((a) => a.bookings))} />
        <Kpi label={tr("aff.kpi.earned")} value={fmt.money(sum((a) => a.earnedFils))} />
        <Kpi label={tr("aff.kpi.owed")} value={fmt.money(sum((a) => Math.max(0, a.owedFils)))} />
      </div>

      <Card title={tr("aff.title")} actions={<Link to="/settings?tab=referral" className="small strong">{tr("aff.friendReferral")}</Link>}>
        <ErrorText error={list.error} onRetry={() => void list.reload()} />
        <Table columns={cols} rows={list.data} loading={list.loading} rowKey={(a) => a.id} onRowClick={(a) => setViewing(a.id)} empty={<p className="muted small">{tr("aff.empty")}</p>} maxHeight={560} />
      </Card>

      {editing && <AffiliateDialog affiliate={editing === "new" ? null : editing} onClose={() => setEditing(null)} onSaved={() => void list.reload()} />}
      {viewing && <DetailDialog id={viewing} onClose={() => setViewing(null)} onChanged={() => void list.reload()} />}
    </div>
  );
}

// ── One affiliate: link, money and payments ──────────────────────────────────
function DetailDialog({ id, onClose, onChanged }: { id: string; onClose: () => void; onChanged: () => void }) {
  const tr = useT();
  const fmt = useFmt();
  const { can } = usePermission();
  const detail = useApi<AffiliateDetail>(`/v1/admin/affiliates/${id}`);
  const act = useAction();
  const [amount, setAmount] = useState<string | null>(null);
  const [method, setMethod] = useState<AffiliatePayoutMethod>("zelle");
  const [reference, setReference] = useState("");
  const a = detail.data;
  const owed = Math.max(0, a?.owedFils ?? 0);

  async function record() {
    const amountFils = toFils(amount ?? filsToInput(owed));
    if (amountFils == null || amountFils <= 0 || amountFils > owed) return act.setError(tr("aff.paymentTooLarge", { amount: fmt.money(owed) }));
    await act.run(
      () => api.post(`/v1/admin/affiliates/${id}/payouts`, { amountFils, method, reference: reference.trim() || null }),
      async () => {
        setAmount(null);
        setReference("");
        await detail.reload();
        onChanged();
      },
    );
  }

  const methodName = (m: string) => tr(`aff.method.${m}` as StringKey);

  return (
    <Modal open width={900} title={a ? `${a.name} · ${a.code}` : tr("aff.title")} onClose={onClose} footer={<button type="button" className="btn ghost" onClick={onClose}>{tr("c.close")}</button>}>
      <ErrorText error={detail.error} onRetry={() => void detail.reload()} />
      {!a ? (
        !detail.error && <Loading />
      ) : (
        <div className="stack gap16">
          <Field label={tr("aff.link")} hint={tr("aff.linkHint")}>
            <div className="row gap8">
              <TextInput readOnly value={a.link} className="mono" onFocus={(e) => e.currentTarget.select()} />
              <CopyLink link={a.link} />
            </div>
          </Field>
          <div className="grid kpis">
            <Kpi label={tr("aff.visits")} value={fmt.num(a.linkVisits)} />
            <Kpi label={tr("aff.earned")} value={fmt.money(a.earnedFils)} />
            <Kpi label={tr("aff.paid")} value={fmt.money(a.paidFils)} />
            <Kpi label={tr("aff.col.owed")} value={fmt.money(owed)} />
          </div>
          {a.owedFils < 0 && <Notice tone="warn">{tr("aff.overpaid", { amount: fmt.money(-a.owedFils) })}</Notice>}
          {a.notes && <p className="muted small">{a.notes}</p>}

          {can("payouts.record") && owed > 0 && (
            <div className="stack gap8">
              <h3 className="h3">{tr("aff.recordPayment")}</h3>
              <FormGrid cols={3}>
                <Field label={tr("c.amountUsd")}>
                  <MoneyInput value={amount ?? filsToInput(owed)} onChange={setAmount} />
                </Field>
                <Field label={tr("aff.method")}>
                  <Select value={method} onChange={(e) => setMethod(e.target.value as AffiliatePayoutMethod)} options={(["zelle", "bank_transfer", "cash", "other"] as const).map((m) => ({ value: m, label: methodName(m) }))} />
                </Field>
                <Field label={tr("aff.reference")} hint={tr("c.optional")}>
                  <TextInput value={reference} maxLength={100} onChange={(e) => setReference(e.target.value)} />
                </Field>
              </FormGrid>
              <ErrorText error={act.error} />
              <div>
                <button type="button" className="btn primary" disabled={act.busy} onClick={() => void record()}>{tr("aff.record")}</button>
              </div>
            </div>
          )}

          <h3 className="h3">{tr("aff.commissions")}</h3>
          <Table
            columns={[
              { key: "ref", header: tr("aff.col.booking"), render: (r) => <Link to={`/bookings/${r.bookingId}`} className="mono">{r.ref}</Link> },
              { key: "customer", header: tr("aff.col.customer"), render: (r) => r.customer ?? "—" },
              { key: "date", header: tr("c.date"), render: (r) => fmt.date(r.createdAt) },
              { key: "base", header: tr("aff.col.base"), align: "right", render: (r) => fmt.money(r.baseFils) },
              { key: "amount", header: tr("aff.col.commission"), align: "right", render: (r) => <span className="strong">{fmt.money(r.amountFils)}</span> },
            ]}
            rows={a.commissions}
            rowKey={(r) => r.id}
            empty={<p className="muted small">{tr("aff.noCommissions")}</p>}
            maxHeight={220}
          />

          <h3 className="h3">{tr("aff.upcoming")}</h3>
          <Table
            columns={[
              { key: "ref", header: tr("aff.col.booking"), render: (r) => <Link to={`/bookings/${r.bookingId}`} className="mono">{r.ref}</Link> },
              { key: "customer", header: tr("aff.col.customer"), render: (r) => r.customer ?? "—" },
              { key: "date", header: tr("c.date"), render: (r) => fmt.dateTime(r.startAt) },
              { key: "base", header: tr("aff.col.base"), align: "right", render: (r) => fmt.money(r.subtotalFils) },
            ]}
            rows={a.upcoming}
            rowKey={(r) => r.bookingId}
            empty={<p className="muted small">{tr("aff.noUpcoming")}</p>}
            maxHeight={220}
          />

          <h3 className="h3">{tr("aff.payments")}</h3>
          <Table
            columns={[
              { key: "date", header: tr("c.date"), render: (r) => fmt.date(r.createdAt) },
              { key: "method", header: tr("aff.col.method"), render: (r) => methodName(r.method) },
              { key: "reference", header: tr("aff.col.reference"), render: (r) => r.reference ?? "—" },
              { key: "amount", header: tr("c.amount"), align: "right", render: (r) => <span className="strong">{fmt.money(r.amountFils)}</span> },
            ]}
            rows={a.payouts}
            rowKey={(r) => r.id}
            empty={<p className="muted small">{tr("aff.noPayments")}</p>}
            maxHeight={220}
          />
        </div>
      )}
    </Modal>
  );
}

// ── Add / edit ───────────────────────────────────────────────────────────────
function AffiliateDialog({ affiliate, onClose, onSaved }: { affiliate: Affiliate | null; onClose: () => void; onSaved: () => void }) {
  const tr = useT();
  const act = useAction();
  const [f, setF] = useState({
    name: affiliate?.name ?? "",
    phone: affiliate?.phone ?? "",
    email: affiliate?.email ?? "",
    notes: affiliate?.notes ?? "",
    code: affiliate?.code ?? "",
    discountType: affiliate?.discountType ?? ("percent" as "percent" | "fixed"),
    discountPct: affiliate ? bpsToPct(affiliate.discountBps ?? 0) : "10",
    discountAmount: filsToInput(affiliate?.discountFils ?? null),
    newCustomersOnly: affiliate?.newCustomersOnly ?? true,
    commissionType: affiliate?.commissionType ?? ("percent" as "percent" | "fixed"),
    commissionPct: affiliate ? bpsToPct(affiliate.commissionBps ?? null) : "10",
    commissionAmount: filsToInput(affiliate?.commissionFils ?? null),
    everyBooking: affiliate?.everyBooking ?? false,
    active: affiliate?.active ?? true,
  });
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((s) => ({ ...s, [k]: v }));

  async function submit() {
    const name = f.name.trim();
    const code = f.code.trim().toUpperCase();
    if (!name) return act.setError(tr("aff.f.nameRequired"));
    if (!/^[A-Z0-9_-]{3,30}$/.test(code)) return act.setError(tr("aff.f.codeHint"));
    const discountBps = f.discountType === "percent" ? pctToBps(f.discountPct || "0") : null;
    const discountFils = f.discountType === "fixed" ? toFils(f.discountAmount || "0") : null;
    const discount = f.discountType === "percent" ? discountBps : discountFils;
    if (discount == null || discount < 0 || (f.discountType === "percent" && discount > 10_000)) return act.setError(tr("aff.f.discountInvalid"));
    const commissionBps = f.commissionType === "percent" ? pctToBps(f.commissionPct) : null;
    const commissionFils = f.commissionType === "fixed" ? toFils(f.commissionAmount) : null;
    const commission = f.commissionType === "percent" ? commissionBps : commissionFils;
    if (commission == null || commission <= 0 || (f.commissionType === "percent" && commission > 10_000)) return act.setError(tr("aff.f.commissionInvalid"));
    const body = {
      name,
      phone: f.phone.trim() || null,
      email: f.email.trim() || null,
      notes: f.notes.trim() || null,
      code,
      discountType: f.discountType,
      discountBps,
      discountFils,
      newCustomersOnly: f.newCustomersOnly,
      commissionType: f.commissionType,
      commissionBps,
      commissionFils,
      everyBooking: f.everyBooking,
      active: f.active,
    };
    await act.run(
      () => (affiliate ? api.put(`/v1/admin/affiliates/${affiliate.id}`, body) : api.post("/v1/admin/affiliates", body)),
      () => {
        onSaved();
        onClose();
      },
    );
  }

  return (
    <Modal open width={640} title={affiliate ? tr("aff.edit") : tr("aff.new")} onClose={onClose} onSubmit={submit} busy={act.busy} error={act.error}>
      <FormGrid cols={2}>
        <Field label={tr("c.name")}>
          <TextInput value={f.name} maxLength={80} onChange={(e) => set("name", e.target.value)} />
        </Field>
        <Field label={tr("aff.f.code")} hint={tr("aff.f.codeHint")}>
          <TextInput value={f.code} maxLength={30} className="mono" onChange={(e) => set("code", e.target.value.toUpperCase().replace(/\s/g, ""))} />
        </Field>
        <Field label={tr("aff.f.contact")} hint={tr("aff.f.contactHint")}>
          <TextInput inputMode="tel" value={f.phone} maxLength={30} onChange={(e) => set("phone", e.target.value)} />
        </Field>
        <Field label={tr("c.email")} hint={tr("c.optional")}>
          <TextInput type="email" value={f.email} onChange={(e) => set("email", e.target.value)} />
        </Field>
      </FormGrid>

      <h3 className="h3">{tr("aff.f.commissionSection")}</h3>
      <div className="row gap16 wrap">
        <Radio name="ctype" checked={f.commissionType === "percent"} onChange={() => set("commissionType", "percent")} label={tr("aff.f.percentType")} />
        <Radio name="ctype" checked={f.commissionType === "fixed"} onChange={() => set("commissionType", "fixed")} label={tr("aff.f.fixedType")} />
      </div>
      <FormGrid cols={2}>
        {f.commissionType === "percent" ? (
          <Field label={tr("aff.f.percent")} hint={tr("aff.f.commissionHint")}>
            <TextInput inputMode="decimal" value={f.commissionPct} onChange={(e) => set("commissionPct", e.target.value)} />
          </Field>
        ) : (
          <Field label={tr("c.amountUsd")}>
            <MoneyInput value={f.commissionAmount} onChange={(v) => set("commissionAmount", v)} />
          </Field>
        )}
      </FormGrid>
      <Checkbox checked={f.everyBooking} onChange={(v) => set("everyBooking", v)} label={tr("aff.f.every")} />

      <h3 className="h3">{tr("aff.f.customerSection")}</h3>
      <div className="row gap16 wrap">
        <Radio name="dtype" checked={f.discountType === "percent"} onChange={() => set("discountType", "percent")} label={tr("aff.f.percentType")} />
        <Radio name="dtype" checked={f.discountType === "fixed"} onChange={() => set("discountType", "fixed")} label={tr("aff.f.fixedType")} />
      </div>
      <FormGrid cols={2}>
        {f.discountType === "percent" ? (
          <Field label={tr("aff.f.percent")} hint={tr("aff.f.discountHint")}>
            <TextInput inputMode="decimal" value={f.discountPct} onChange={(e) => set("discountPct", e.target.value)} />
          </Field>
        ) : (
          <Field label={tr("c.amountUsd")} hint={tr("aff.f.discountHint")}>
            <MoneyInput value={f.discountAmount} onChange={(v) => set("discountAmount", v)} />
          </Field>
        )}
      </FormGrid>
      <Checkbox checked={f.newCustomersOnly} onChange={(v) => set("newCustomersOnly", v)} label={tr("aff.f.newOnly")} />

      <Field label={tr("c.notes")} hint={tr("c.optional")}>
        <TextArea rows={2} value={f.notes} maxLength={1000} onChange={(e) => set("notes", e.target.value)} />
      </Field>
      <Checkbox checked={f.active} onChange={(v) => set("active", v)} label={tr("c.active")} />
    </Modal>
  );
}
