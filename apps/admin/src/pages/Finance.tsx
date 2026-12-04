import { Icon } from "../components/Icon";
import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { api } from "../auth";
import { useAction, useApi, usePermission, qs } from "../hooks";
import { useLocale } from "../locale";
import { useT } from "../strings";
import { addMonths, filsToInput, localMonth, localToday, toFils, useFmt } from "../format";
import type { BankDetails, BusinessListRow, FinanceSummary, Invoice, PartnerBalance, PayoutRow, TransactionRow } from "../api/types";
import { Badge, Card, ErrorText, KV, Kpi, Money, Notice, PageHeader, Tabs } from "../components/ui";
import { Table, type Column } from "../components/Table";
import { Modal } from "../components/Modal";
import { Field, FormGrid, MoneyInput, Radio, TextArea, TextInput } from "../components/Field";
import { FileUpload } from "../components/FileUpload";
import { downloadFromApi } from "./money/download";
import "../styles/money.css";

type Tab = "payouts" | "transactions" | "invoices";

export function FinancePage() {
  const tr = useT();
  const fmt = useFmt();
  const { err } = useLocale();
  const [params, setParams] = useSearchParams();
  const month = params.get("month") ?? localMonth();
  const [tab, setTab] = useState<Tab>((params.get("tab") as Tab) ?? "payouts");
  const [exportError, setExportError] = useState<string | null>(null);
  const summary = useApi<FinanceSummary>(`/v1/admin/finance/summary${qs({ month })}`);
  const thisMonth = localMonth();

  const setMonth = (m: string) => {
    const p = new URLSearchParams(params);
    p.set("month", m);
    setParams(p, { replace: true });
  };
  const changeTab = (t: Tab) => {
    setTab(t);
    const p = new URLSearchParams(params);
    p.set("tab", t);
    setParams(p, { replace: true });
  };

  async function exportCsv() {
    setExportError(null);
    try {
      await downloadFromApi(`/v1/admin/finance/export.csv${qs({ month })}`, `transactions-${month}.csv`);
    } catch (e) {
      setExportError(err(e));
    }
  }

  const s = summary.data;
  return (
    <div className="page">
      <PageHeader
        title={tr("fin.title")}
        subtitle={tr("fin.subtitle", { month: fmt.month(month) })}
        actions={
          <>
            <div className="month-picker">
              <button className="btn secondary small" onClick={() => setMonth(addMonths(month, -1))} aria-label={tr("c.previous")}>
                <Icon name="chevron-left" size={16} />
              </button>
              <span className="strong">{fmt.month(month)}</span>
              <button className="btn secondary small" disabled={month >= thisMonth} onClick={() => setMonth(addMonths(month, 1))} aria-label={tr("c.next")}>
                <Icon name="chevron-right" size={16} />
              </button>
            </div>
            <button className="btn secondary small" onClick={() => void exportCsv()}>
              {tr("fin.exportAccounting")}
            </button>
          </>
        }
      />
      <ErrorText error={exportError} />
      <ErrorText error={summary.error} onRetry={() => void summary.reload()} />
      <section className="grid kpis" aria-label={tr("fin.summary")}>
        <Kpi label={tr("fin.gross")} value={s ? fmt.money(s.grossFils) : "…"} hint={s ? tr("fin.bookingsCount", { n: s.bookings }) : undefined} />
        {!!s?.vatFils && <Kpi label={tr("fin.tax")} value={fmt.money(s.vatFils)} />}
        <Kpi label={tr("fin.commission")} value={s ? fmt.money(s.netCommissionFils) : "…"} hint={tr("fin.commissionHint")} />
        <Kpi label={tr("fin.payoutsDue")} value={s ? fmt.money(s.payoutsDueFils) : "…"} hint={tr("fin.payoutsDueHint")} tone="warn" />
        <Kpi label={tr("fin.refunds")} value={s ? fmt.money(s.refundsFils) : "…"} tone="bad" hint={tr("fin.refundsHint")} />
      </section>

      <Tabs<Tab>
        tabs={[
          { key: "payouts", label: tr("fin.tab.payouts") },
          { key: "transactions", label: tr("fin.tab.transactions") },
          { key: "invoices", label: tr("fin.tab.invoices") },
        ]}
        value={tab}
        onChange={changeTab}
      />
      {tab === "payouts" && <PayoutsTab month={month} onChanged={() => void summary.reload()} />}
      {tab === "transactions" && <TransactionsTab month={month} />}
      {tab === "invoices" && <InvoicesTab month={month} />}
    </div>
  );
}

// ── Partner payouts ──────────────────────────────────────────────────────────

function PayoutsTab({ month, onChanged }: { month: string; onChanged: () => void }) {
  const tr = useT();
  const fmt = useFmt();
  const { can, role } = usePermission();
  const balances = useApi<PartnerBalance[]>("/v1/admin/finance/balances");
  const payouts = useApi<PayoutRow[]>(`/v1/admin/finance/payouts${qs({ month })}`);
  const [paying, setPaying] = useState<PartnerBalance | null>(null);
  const [bankOf, setBankOf] = useState<PartnerBalance | null>(null);
  const canRecord = can("payouts.record");
  const canSeeBank = role === "finance" || role === "super_admin";

  const held = (balances.data ?? []).flatMap((b) => b.heldForDisputes.map((h) => ({ ...h, name: b.name })));

  const cols: Column<PartnerBalance>[] = [
    {
      key: "partner",
      header: tr("c.partner"),
      render: (b) => (
        <div className="stack gap4">
          <Link to={`/partners/${b.partnerId}`} className="strong">
            {b.name ?? "—"}
          </Link>
          <span className="hint">{b.code}</span>
        </div>
      ),
    },
    { key: "jobs", header: tr("fin.col.jobs"), align: "right", render: (b) => b.jobs },
    { key: "pay", header: tr("fin.col.earnings"), align: "right", render: (b) => <Money fils={b.jobPayFils} /> },
    { key: "tips", header: tr("fin.col.tips"), align: "right", render: (b) => <Money fils={b.tipsFils} /> },
    { key: "bonus", header: tr("fin.col.bonus"), align: "right", render: (b) => <Money fils={b.bonusFils} /> },
    { key: "ded", header: tr("fin.col.deductions"), align: "right", render: (b) => <Money fils={b.deductionsFils} /> },
    { key: "paid", header: tr("fin.col.paidOut"), align: "right", render: (b) => <Money fils={b.paidOutFils} /> },
    { key: "cash", header: tr("fin.col.cashHeld"), align: "right", render: (b) => <Money fils={b.cashHeldFils ? -b.cashHeldFils : 0} /> },
    { key: "payable", header: tr("fin.col.payable"), align: "right", render: (b) => <Money fils={b.payableFils} strong /> },
    {
      key: "bank",
      header: tr("fin.col.bank"),
      render: (b) =>
        b.onHold ? (
          <Badge tone="warn">{b.bank ? b.onHold : tr("fin.noBank")}</Badge>
        ) : b.bank ? (
          <span className="small">
            {b.bank.bankName ?? ""} •••• {b.bank.last4}
          </span>
        ) : (
          "—"
        ),
    },
    {
      key: "held",
      header: tr("fin.col.held"),
      wrap: true,
      render: (b) => (b.heldForDisputes.length ? <span className="small">{b.heldForDisputes.map((h) => `${h.ref} (${fmt.money(h.amountFils)})`).join(", ")}</span> : "—"),
    },
    {
      key: "actions",
      header: "",
      align: "right",
      render: (b) => (
        <div className="row gap8" style={{ justifyContent: "flex-end" }}>
          {canSeeBank && b.bank && (
            <button className="btn ghost xs" onClick={() => setBankOf(b)}>
              {tr("fin.revealBank")}
            </button>
          )}
          {canRecord && (
            <button className="btn primary xs" disabled={b.payableFils <= 0 && b.cashHeldFils <= 0} onClick={() => setPaying(b)}>
              {tr("fin.recordPayout")}
            </button>
          )}
        </div>
      ),
    },
  ];

  const payoutCols: Column<PayoutRow>[] = [
    { key: "date", header: tr("c.date"), render: (r) => fmt.dateTime(r.p.paidAt) },
    { key: "partner", header: tr("c.partner"), render: (r) => <Link to={`/partners/${r.p.partnerId}`}>{r.name ?? "—"}</Link> },
    { key: "method", header: tr("c.method"), render: (r) => tr(`pay.${r.p.method}`) },
    { key: "ref", header: tr("c.reference"), render: (r) => r.p.bankReference ?? "—" },
    { key: "note", header: tr("c.note"), wrap: true, render: (r) => r.p.note ?? "—" },
    { key: "amount", header: tr("c.amount"), align: "right", render: (r) => <Money fils={r.p.amountFils} strong /> },
  ];

  return (
    <>
      <Card
        title={tr("fin.balancesTitle")}
        actions={<span className="muted small">{tr("fin.balancesHint")}</span>}
        pad={false}
      >
        <div style={{ padding: "0 20px 16px" }} className="stack gap12">
          {!canRecord && <Notice tone="info">{tr("fin.financeOnly")}</Notice>}
          <ErrorText error={balances.error} onRetry={() => void balances.reload()} />
          <Table columns={cols} rows={balances.data} loading={balances.loading} rowKey={(b) => b.partnerId} maxHeight={560} empty={<span className="muted">{tr("fin.noBalances")}</span>} />
          {held.length > 0 && (
            <Notice tone="warn">
              {tr("fin.heldNotice", { list: held.map((h) => `${h.ref} (${fmt.money(h.amountFils)}, ${h.name ?? "—"})`).join(", ") })}
            </Notice>
          )}
        </div>
      </Card>

      <Card title={tr("fin.payoutsTitle", { month: fmt.month(month) })} pad={false}>
        <div style={{ padding: "0 20px 16px" }}>
          <ErrorText error={payouts.error} onRetry={() => void payouts.reload()} />
          <Table columns={payoutCols} rows={payouts.data} loading={payouts.loading} rowKey={(r) => r.p.id} maxHeight={420} empty={<span className="muted">{tr("fin.noPayouts")}</span>} />
        </div>
      </Card>

      {paying && (
        <RecordPayoutDialog
          balance={paying}
          onClose={() => setPaying(null)}
          onDone={() => {
            setPaying(null);
            void balances.reload();
            void payouts.reload();
            onChanged();
          }}
        />
      )}
      {bankOf && <BankDialog balance={bankOf} onClose={() => setBankOf(null)} />}
    </>
  );
}

function RecordPayoutDialog({ balance, onClose, onDone }: { balance: PartnerBalance; onClose: () => void; onDone: () => void }) {
  const tr = useT();
  const fmt = useFmt();
  const act = useAction();
  const [amount, setAmount] = useState(filsToInput(Math.max(0, balance.payableFils)));
  const [method, setMethod] = useState<"bank_transfer" | "cash">("bank_transfer");
  const [reference, setReference] = useState("");
  const [settle, setSettle] = useState(filsToInput(Math.max(0, balance.cashHeldFils)));
  const [proofKey, setProofKey] = useState<string | null>(null);
  const [note, setNote] = useState("");

  async function submit() {
    const amountFils = toFils(amount);
    const settleFils = toFils(settle || "0") ?? 0;
    if (!amountFils || amountFils <= 0) return act.setError(tr("fin.err.amount"));
    if (settleFils < 0 || settleFils > Math.max(0, balance.cashHeldFils)) return act.setError(tr("fin.err.settle", { max: fmt.money(balance.cashHeldFils) }));
    if (method === "bank_transfer" && !reference.trim()) return act.setError(tr("fin.err.reference"));
    await act.run(
      () =>
        api.post("/v1/admin/finance/payouts", {
          partnerId: balance.partnerId,
          amountFils,
          method,
          bankReference: reference.trim() || undefined,
          proofKey: proofKey ?? undefined,
          note: note.trim() || undefined,
          settleCashFils: settleFils,
        }),
      onDone,
    );
  }

  return (
    <Modal open title={tr("fin.recordPayoutFor", { name: balance.name ?? balance.code ?? "" })} onClose={onClose} onSubmit={submit} busy={act.busy} error={act.error} submitLabel={tr("fin.recordPayout")} width={560}>
      <div className="price-lines">
        <div className="line">
          <span>{tr("fin.col.payable")}</span>
          <Money fils={balance.payableFils} strong />
        </div>
        <div className="line">
          <span>{tr("fin.col.cashHeld")}</span>
          <Money fils={balance.cashHeldFils} />
        </div>
        {balance.bank && (
          <div className="line">
            <span>{tr("fin.col.bank")}</span>
            <span>
              {balance.bank.holderName} · {balance.bank.bankName ?? ""} •••• {balance.bank.last4}
            </span>
          </div>
        )}
      </div>
      <p className="hint">{tr("fin.payoutExplain")}</p>
      <FormGrid>
        <Field label={tr("fin.payAmount")}>
          <MoneyInput value={amount} onChange={setAmount} required />
        </Field>
        <Field label={tr("fin.settleCash")} hint={tr("fin.settleCashHint")}>
          <MoneyInput value={settle} onChange={setSettle} disabled={balance.cashHeldFils <= 0} />
        </Field>
      </FormGrid>
      <Field label={tr("c.method")}>
        <div className="row gap16 wrap">
          <Radio name="payout-method" checked={method === "bank_transfer"} onChange={() => setMethod("bank_transfer")} label={tr("pay.bank_transfer")} />
          <Radio name="payout-method" checked={method === "cash"} onChange={() => setMethod("cash")} label={tr("pay.cash")} />
        </div>
      </Field>
      <Field label={method === "bank_transfer" ? tr("fin.bankReference") : `${tr("fin.bankReference")} (${tr("c.optional")})`}>
        <TextInput value={reference} onChange={(e) => setReference(e.target.value)} maxLength={100} />
      </Field>
      <Field label={`${tr("fin.proof")} (${tr("c.optional")})`}>
        <FileUpload purpose="proof" value={proofKey} onChange={setProofKey} />
      </Field>
      <Field label={`${tr("c.note")} (${tr("c.optional")})`}>
        <TextArea value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} />
      </Field>
    </Modal>
  );
}

function BankDialog({ balance, onClose }: { balance: PartnerBalance; onClose: () => void }) {
  const tr = useT();
  const bank = useApi<BankDetails>(`/v1/admin/partners/${balance.partnerId}/bank`);
  return (
    <Modal
      open
      title={tr("fin.bankTitle", { name: balance.name ?? "" })}
      onClose={onClose}
      footer={
        <button className="btn primary" onClick={onClose}>
          {tr("c.close")}
        </button>
      }
    >
      <ErrorText error={bank.error} />
      {bank.loading && <p className="muted">{tr("c.loading")}</p>}
      {bank.data && (
        <div className="stack gap8">
          <span className="label">{bank.data.holderName}</span>
          <KV
            items={[
              [tr("fin.routingNumber"), <span className="mono">{bank.data.routingNumber}</span>],
              [tr("fin.accountNumber"), <span className="mono">{bank.data.accountNumber}</span>],
            ]}
          />
          <span className="hint">{bank.data.bankName ?? ""}</span>
          <span className="hint">{tr("fin.bankAudit")}</span>
        </div>
      )}
    </Modal>
  );
}

// ── Transactions ─────────────────────────────────────────────────────────────

function TransactionsTab({ month }: { month: string }) {
  const tr = useT();
  const fmt = useFmt();
  const [kind, setKind] = useState<"" | "charge" | "refund">("");
  const list = useApi<TransactionRow[]>(`/v1/admin/finance/transactions${qs({ month, kind })}`);

  const cols: Column<TransactionRow>[] = [
    { key: "date", header: tr("c.date"), render: (r) => fmt.dateTime(r.p.createdAt) },
    { key: "booking", header: tr("c.booking"), render: (r) => (r.p.bookingId ? <Link to={`/bookings/${r.p.bookingId}`}>{r.ref ?? "—"}</Link> : "—") },
    { key: "customer", header: tr("c.customer"), render: (r) => r.customer ?? "—" },
    { key: "kind", header: tr("fin.col.kind"), render: (r) => <Badge tone={r.p.kind === "refund" ? "warn" : "brand"}>{tr(`payKind.${r.p.kind}`)}</Badge> },
    { key: "method", header: tr("c.method"), render: (r) => tr(`pay.${r.p.method}`) },
    { key: "state", header: tr("c.status"), render: (r) => <Badge tone={r.p.state === "succeeded" ? "ok" : r.p.state === "failed" ? "bad" : "neutral"}>{tr(`payState.${r.p.state}`)}</Badge> },
    { key: "amount", header: tr("c.amount"), align: "right", render: (r) => <Money fils={r.p.kind === "refund" ? -r.p.amountFils : r.p.amountFils} strong /> },
    { key: "ref", header: tr("c.reference"), render: (r) => <span className="mono">{r.p.manualReference ?? r.p.providerRef ?? "—"}</span> },
    { key: "reason", header: tr("c.reason"), wrap: true, render: (r) => r.p.reason ?? "—" },
  ];

  const totals = useMemo(() => {
    const ok = (list.data ?? []).filter((r) => r.p.state === "succeeded");
    return {
      charges: ok.filter((r) => r.p.kind === "charge").reduce((s, r) => s + r.p.amountFils, 0),
      refunds: ok.filter((r) => r.p.kind === "refund").reduce((s, r) => s + r.p.amountFils, 0),
    };
  }, [list.data]);

  return (
    <Card
      title={tr("fin.transactionsTitle")}
      actions={
        <Tabs<"" | "charge" | "refund">
          tabs={[
            { key: "", label: tr("c.all") },
            { key: "charge", label: tr("fin.charges") },
            { key: "refund", label: tr("fin.refunds") },
          ]}
          value={kind}
          onChange={setKind}
        />
      }
    >
      <ErrorText error={list.error} onRetry={() => void list.reload()} />
      <div className="row gap16 wrap small">
        <span>
          {tr("fin.chargesTotal")}: <Money fils={totals.charges} strong />
        </span>
        <span>
          {tr("fin.refundsTotal")}: <Money fils={totals.refunds} strong />
        </span>
        {list.data && list.data.length >= 500 && <span className="hint">{tr("fin.capped")}</span>}
      </div>
      <Table columns={cols} rows={list.data} loading={list.loading} rowKey={(r) => r.p.id} maxHeight={620} empty={<span className="muted">{tr("fin.noTransactions")}</span>} />
    </Card>
  );
}

// ── Invoices ─────────────────────────────────────────────────────────────────

function InvoicesTab({ month }: { month: string }) {
  const tr = useT();
  const fmt = useFmt();
  const { can } = usePermission();
  const invoices = useApi<Invoice[]>("/v1/admin/invoices");
  const businesses = useApi<BusinessListRow[]>("/v1/admin/businesses");
  const gen = useAction();
  const [generated, setGenerated] = useState<number | null>(null);
  const [paying, setPaying] = useState<Invoice | null>(null);
  const canRecord = can("payouts.record");
  const bizName = (id: string | null) => (id ? businesses.data?.find((b) => b.id === id)?.name ?? "—" : "—");
  const today = localToday();

  async function generate() {
    setGenerated(null);
    await gen.run(
      () => api.post<Invoice[]>("/v1/admin/invoices/generate", { month }),
      (out) => {
        setGenerated(out.length);
        void invoices.reload();
      },
    );
  }

  const cols: Column<Invoice>[] = [
    { key: "ref", header: tr("fin.col.invoice"), render: (i) => <span className="strong">{i.ref}</span> },
    { key: "biz", header: tr("fin.col.business"), render: (i) => (i.businessId ? <Link to={`/customers/business/${i.businessId}`}>{bizName(i.businessId)}</Link> : "—") },
    { key: "period", header: tr("fin.col.period"), render: (i) => `${fmt.plainDate(i.periodStart)} – ${fmt.plainDate(i.periodEnd)}` },
    { key: "lines", header: tr("fin.col.lines"), wrap: true, render: (i) => <span className="small">{i.lines.map((l) => l.label).join(" · ")}</span> },
    { key: "sub", header: tr("fin.col.subtotal"), align: "right", render: (i) => <Money fils={i.subtotalFils} /> },
    ...(invoices.data?.some((i) => i.vatFils !== 0) ? [{ key: "tax", header: tr("fin.col.tax"), align: "right" as const, render: (i: Invoice) => <Money fils={i.vatFils} /> }] : []),
    { key: "total", header: tr("c.total"), align: "right", render: (i) => <Money fils={i.totalFils} strong /> },
    { key: "due", header: tr("fin.col.due"), render: (i) => fmt.plainDate(i.dueOn) },
    {
      key: "status",
      header: tr("c.status"),
      render: (i) =>
        i.status === "paid" ? (
          <Badge tone="ok">{tr("fin.inv.paid")}</Badge>
        ) : i.status === "void" ? (
          <Badge>{tr("fin.inv.void")}</Badge>
        ) : i.dueOn < today ? (
          <Badge tone="bad">{tr("fin.inv.overdue")}</Badge>
        ) : (
          <Badge tone="info">{tr("fin.inv.issued")}</Badge>
        ),
    },
    {
      key: "act",
      header: "",
      align: "right",
      render: (i) =>
        i.status === "issued" && canRecord ? (
          <button className="btn secondary xs" onClick={() => setPaying(i)}>
            {tr("fin.markPaid")}
          </button>
        ) : null,
    },
  ];

  return (
    <Card
      title={tr("fin.invoicesTitle")}
      actions={
        canRecord ? (
          <button className="btn primary small" disabled={gen.busy} onClick={() => void generate()}>
            {gen.busy ? tr("c.saving") : tr("fin.generate", { month: fmt.month(month) })}
          </button>
        ) : undefined
      }
    >
      <ErrorText error={gen.error} />
      {generated != null && <Notice tone={generated ? "ok" : "info"}>{generated ? tr("fin.generated", { n: generated }) : tr("fin.generatedNone")}</Notice>}
      <ErrorText error={invoices.error} onRetry={() => void invoices.reload()} />
      <Table columns={cols} rows={invoices.data} loading={invoices.loading} rowKey={(i) => i.id} maxHeight={620} empty={<span className="muted">{tr("fin.noInvoices")}</span>} />
      {paying && (
        <MarkInvoicePaidDialog
          invoice={paying}
          onClose={() => setPaying(null)}
          onDone={() => {
            setPaying(null);
            void invoices.reload();
          }}
        />
      )}
    </Card>
  );
}

function MarkInvoicePaidDialog({ invoice, onClose, onDone }: { invoice: Invoice; onClose: () => void; onDone: () => void }) {
  const tr = useT();
  const act = useAction();
  const [reference, setReference] = useState("");
  return (
    <Modal
      open
      title={tr("fin.markPaidTitle", { ref: invoice.ref })}
      onClose={onClose}
      busy={act.busy}
      error={act.error}
      submitLabel={tr("fin.markPaid")}
      submitDisabled={reference.trim().length < 2}
      onSubmit={() => void act.run(() => api.post(`/v1/admin/invoices/${invoice.id}/mark-paid`, { reference: reference.trim() }), onDone)}
    >
      <div className="price-lines">
        <div className="line total">
          <span>{tr("c.total")}</span>
          <Money fils={invoice.totalFils} />
        </div>
      </div>
      <Field label={tr("fin.bankReference")}>
        <TextInput value={reference} onChange={(e) => setReference(e.target.value)} maxLength={100} required />
      </Field>
    </Modal>
  );
}
