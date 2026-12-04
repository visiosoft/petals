import { SearchField } from "../../components/ListKit";
import { Icon } from "../../components/Icon";
import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import type { BusinessListRow, CustomerDetail, CustomerListRow } from "../../api/types";
import { api } from "../../auth";
import { Field, FormGrid, MoneyInput, TextArea, TextInput } from "../../components/Field";
import { Modal } from "../../components/Modal";
import { useNames } from "../../components/pickers";
import { Pagination, Table, type Column } from "../../components/Table";
import { Avatar, Badge, Card, ErrorText, Loading, Money, PageHeader, Tabs } from "../../components/ui";
import { qs, useAction, useApi } from "../../hooks";
import { localToday, toFils, useFmt } from "../../format";
import { useT, type StringKey, type Tr } from "../../strings";
import "../../styles/people.css";

type Tab = "individuals" | "business";

/** Same cap as the server (customer.service.ts). */
const WALLET_CREDIT_MAX_FILS = 500_00;

export function freqLabel(tr: Tr, f: string | null | undefined): string {
  return f === "weekly" || f === "biweekly" || f === "monthly" ? tr(`freq.${f}`) : "—";
}

export function CustomersPage() {
  const tr = useT();
  const [params, setParams] = useSearchParams();
  const tab: Tab = params.get("tab") === "business" ? "business" : "individuals";
  const indiv = useApi<{ total: number }>("/v1/admin/customers?page=1");
  const biz = useApi<BusinessListRow[]>("/v1/admin/businesses");

  return (
    <div className="page">
      <PageHeader title={tr("cu.title")} />
      <Tabs<Tab>
        tabs={[
          { key: "individuals", label: tr("cu.tab.individuals"), count: indiv.data?.total ?? null },
          { key: "business", label: tr("cu.tab.business"), count: biz.data?.length ?? null },
        ]}
        value={tab}
        onChange={(k) => setParams(k === "business" ? { tab: "business" } : {}, { replace: true })}
      />
      {tab === "individuals" ? <Individuals /> : <Businesses list={biz.data} loading={biz.loading} error={biz.error} reload={biz.reload} />}
    </div>
  );
}

// ── Individuals ──────────────────────────────────────────────────────────────
function Individuals() {
  const tr = useT();
  const fmt = useFmt();
  const [params, setParams] = useSearchParams();
  const selectedId = params.get("id");
  const [search, setSearch] = useState("");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);

  useEffect(() => {
    const id = window.setTimeout(() => {
      setQ(search.trim());
      setPage(1);
    }, 300);
    return () => window.clearTimeout(id);
  }, [search]);

  const { data, loading, error, reload } = useApi<{ total: number; rows: CustomerListRow[] }>(`/v1/admin/customers${qs({ q, page })}`);

  const select = (id: string | null) => {
    const next = new URLSearchParams(params);
    if (id) next.set("id", id);
    else next.delete("id");
    setParams(next, { replace: true });
  };

  const cols: Column<CustomerListRow>[] = [
    {
      key: "name",
      header: tr("c.customer"),
      render: (c) => (
        <div className="cell-person">
          <Avatar name={c.name} size={30} />
          <span className="strong">{c.name ?? tr("cu.noName")}</span>
          {c.status === "suspended" && <Badge tone="bad">{tr("cu.suspended")}</Badge>}
        </div>
      ),
    },
    { key: "phone", header: tr("c.phone"), render: (c) => fmt.phone(c.phone) },
    { key: "area", header: tr("c.area"), render: (c) => c.area ?? "—" },
    { key: "bookings", header: tr("cu.col.bookings"), align: "right", render: (c) => fmt.num(c.bookings) },
    { key: "spend", header: tr("cu.col.spend"), align: "right", render: (c) => <Money fils={c.lifetimeSpendFils} /> },
    { key: "plan", header: tr("cu.col.plan"), render: (c) => freqLabel(tr, c.plan) },
    { key: "last", header: tr("cu.col.lastBooking"), render: (c) => (c.lastBookingAt ? fmt.dateTime(c.lastBookingAt, { weekday: false }) : "—") },
  ];

  // The server's total ignores the search; when searching, page through what comes back.
  const total = q ? (page - 1) * 50 + (data?.rows.length ?? 0) + (data?.rows.length === 50 ? 1 : 0) : data?.total ?? 0;

  return (
    <div className={selectedId ? "split wide-side" : "stack"}>
      <Card pad={false}>
        <div className="toolbar people-toolbar">
          <SearchField value={search} onChange={setSearch} placeholder={tr("cu.searchPlaceholder")} label={tr("c.search")} />
        </div>
        <ErrorText error={error} onRetry={() => void reload()} />
        <Table columns={cols} rows={data?.rows} loading={loading} rowKey={(c) => c.id} onRowClick={(c) => select(c.id)} selectedKey={selectedId} maxHeight="65vh" />
        <div className="people-pager">
          <Pagination page={page} pageSize={50} total={total} onPage={setPage} />
        </div>
      </Card>
      {selectedId && <CustomerPanel id={selectedId} onClose={() => select(null)} />}
    </div>
  );
}

function CustomerPanel({ id, onClose }: { id: string; onClose: () => void }) {
  const tr = useT();
  const fmt = useFmt();
  const { service } = useNames();
  const { data: c, loading, error, reload } = useApi<CustomerDetail>(`/v1/admin/customers/${id}`);
  const [dialog, setDialog] = useState<"credit" | "note" | null>(null);
  const [amount, setAmount] = useState("");
  const [text, setText] = useState("");
  const act = useAction();

  if (loading) return <Card><Loading /></Card>;
  if (!c) return <Card><ErrorText error={error} onRetry={() => void reload()} /></Card>;

  async function submit() {
    if (dialog === "credit") {
      const fils = toFils(amount);
      if (!fils || fils <= 0 || fils > WALLET_CREDIT_MAX_FILS) {
        act.setError(tr("cu.creditInvalid", { max: fmt.money(WALLET_CREDIT_MAX_FILS) }));
        return;
      }
      await act.run(() => api.post(`/v1/admin/customers/${id}/wallet-credit`, { amountFils: fils, reason: text.trim() }), async () => {
        setDialog(null);
        await reload();
      });
    } else {
      await act.run(() => api.post(`/v1/admin/customers/${id}/notes`, { body: text.trim() }), async () => {
        setDialog(null);
        await reload();
      });
    }
  }

  const open = (d: "credit" | "note") => {
    setAmount("");
    setText("");
    act.setError(null);
    setDialog(d);
  };

  return (
    <Card className="panel-sticky">
      <div className="row between gap8">
        <div className="row gap12">
          <Avatar name={c.name} size={44} />
          <div>
            <div className="h3">{c.name ?? tr("cu.noName")}</div>
            <div className="hint">
              {tr("cu.since", { date: fmt.date(c.createdAt) })} · {c.locale === "es" ? "Español" : "English"}
            </div>
          </div>
        </div>
        <button className="modal-x" onClick={onClose} aria-label={tr("c.close")}><Icon name="x" size={18} /></button>
      </div>
      <div className="small">
        {fmt.phone(c.phone)}
        {c.email && ` · ${c.email}`}
      </div>

      <div className="mini-stats">
        <div><small>{tr("cu.wallet")}</small><b><Money fils={c.walletFils} /></b></div>
        <div><small>{tr("cu.bookings")}</small><b>{c.bookings}</b></div>
        <div><small>{tr("cu.avgRating")}</small><b>{c.avgRatingGiven != null ? <span className="row gap4">{c.avgRatingGiven}<Icon name="star" size={13} /></span> : "—"}</b></div>
        <div><small>{tr("cu.openIssues")}</small><b className={c.openIssues ? "text-bad" : undefined}>{c.openIssues}</b></div>
        <div><small>{tr("cu.referrals")}</small><b>{c.referrals}</b></div>
        <div><small>{tr("cu.referralCode")}</small><b className="mono">{c.referralCode ?? "—"}</b></div>
      </div>

      <div className="row wrap gap8">
        <button className="btn secondary small" onClick={() => open("credit")}>{tr("cu.addCredit")}</button>
        {c.phone && <Link className="btn primary small" to={`/bookings/new?phone=${encodeURIComponent(c.phone)}`}>{tr("cu.newBooking")}</Link>}
        <Link className="btn ghost small" to={`/bookings?customerId=${c.id}`}>{tr("cu.viewBookings")}</Link>
      </div>

      <hr className="divider" />
      <h3 className="section-title">{tr("cu.addresses")}</h3>
      {c.addresses.length === 0 ? (
        <p className="muted small">{tr("cu.noAddresses")}</p>
      ) : (
        <div className="list">
          {c.addresses.map((a) => (
            <div key={a.id} className="list-item">
              <div className="grow">
                <div className="strong">
                  {a.label} {a.isDefault && <Badge tone="brand">{tr("cu.default")}</Badge>}
                </div>
                <div className="small">{[a.line1, a.area, a.city].filter(Boolean).join(", ")}</div>
                {a.accessNotes && <div className="hint">{a.accessNotes}</div>}
              </div>
            </div>
          ))}
        </div>
      )}

      <h3 className="section-title">{tr("cu.recentPayments")}</h3>
      {c.recentPayments.length === 0 ? (
        <p className="muted small">{tr("cu.noPayments")}</p>
      ) : (
        <div className="list">
          {c.recentPayments.map((p) => (
            <div key={p.id} className="list-item">
              <div className="grow">
                <div className="small strong">
                  {fmt.date(p.createdAt)} {p.ref && `· #${p.ref}`}
                </div>
                <div className="hint">
                  {tr(`payKind.${p.kind}`)} · {tr(`pay.${p.method}`)} · {tr(`payState.${p.state}`)}
                </div>
              </div>
              <Money fils={p.kind === "refund" ? -p.amountFils : p.amountFils} />
            </div>
          ))}
        </div>
      )}

      {c.walletEntries.length > 0 && (
        <>
          <h3 className="section-title">{tr("cu.walletHistory")}</h3>
          <div className="list">
            {c.walletEntries.slice(0, 6).map((w) => (
              <div key={w.id} className="list-item">
                <div className="grow">
                  <div className="small">{w.note ?? walletKind(tr, w.kind)}</div>
                  <div className="hint">{fmt.date(w.createdAt)}</div>
                </div>
                <Money fils={w.amountFils} signed />
              </div>
            ))}
          </div>
        </>
      )}

      {c.subscriptions.length > 0 && (
        <>
          <h3 className="section-title">{tr("cu.subscriptions")}</h3>
          <div className="list">
            {c.subscriptions.map((s) => (
              <div key={s.id} className="list-item">
                <div className="grow">
                  <div className="small strong">
                    {freqLabel(tr, s.frequency)} · {service(s.serviceId)}
                  </div>
                  <div className="hint">
                    {tr(`day.${s.dayOfWeek}` as StringKey)} {fmt.clock(s.startTime)} · {tr("c.cleanersHours", { cleaners: s.cleaners, hours: s.durationMin / 60 })}
                  </div>
                </div>
                <Badge tone={s.status === "active" ? "ok" : s.status === "paused" ? "warn" : "neutral"}>{tr(`cu.sub.${s.status}`)}</Badge>
              </div>
            ))}
          </div>
        </>
      )}

      {c.businesses.length > 0 && (
        <>
          <h3 className="section-title">{tr("cu.businesses")}</h3>
          <div className="list">
            {c.businesses.map((b) => (
              <div key={b.id} className="list-item">
                <Link className="grow strong" to={`/customers/business/${b.id}`}>{b.name}</Link>
                <Badge>{memberRole(tr, b.role)}</Badge>
              </div>
            ))}
          </div>
        </>
      )}

      <div className="row between">
        <h3 className="section-title">{tr("c.notes")}</h3>
        <button className="btn ghost small" onClick={() => open("note")}>+ {tr("c.addNote")}</button>
      </div>
      {c.notes.length === 0 ? (
        <p className="muted small">{tr("cu.noNotes")}</p>
      ) : (
        <div className="list">
          {c.notes.map((n) => (
            <div key={n.id} className="list-item">
              <div className="grow">
                <div className="prewrap small">{n.body}</div>
                <div className="hint">
                  {n.author ?? "—"} · {fmt.date(n.createdAt)}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal
        open={dialog != null}
        title={dialog === "credit" ? tr("cu.addCredit") : tr("c.addNote")}
        onClose={() => setDialog(null)}
        onSubmit={submit}
        busy={act.busy}
        error={act.error}
        submitDisabled={text.trim().length < (dialog === "credit" ? 3 : 1)}
      >
        {dialog === "credit" && (
          <Field label={tr("c.amountUsd")} hint={tr("cu.creditHint", { max: fmt.money(WALLET_CREDIT_MAX_FILS) })}>
            <MoneyInput value={amount} onChange={setAmount} required />
          </Field>
        )}
        <Field label={dialog === "credit" ? tr("c.reason") : tr("c.note")}>
          <TextArea value={text} maxLength={dialog === "credit" ? 200 : 1000} onChange={(e) => setText(e.target.value)} />
        </Field>
      </Modal>
    </Card>
  );
}

function walletKind(tr: Tr, kind: string) {
  const known = ["wallet_credit", "wallet_spend", "wallet_refund", "referral"] as const;
  return (known as readonly string[]).includes(kind) ? tr(`cu.wk.${kind as (typeof known)[number]}`) : kind;
}

export function memberRole(tr: Tr, role: string) {
  return role === "owner" || role === "site_manager" || role === "billing" ? tr(`biz.role.${role}`) : role;
}

// ── Business accounts ────────────────────────────────────────────────────────
function Businesses({ list, loading, error, reload }: { list: BusinessListRow[] | null; loading: boolean; error: string | null; reload: () => Promise<void> }) {
  const tr = useT();
  const fmt = useFmt();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ name: "", trn: "", billingEmail: "", credit: "", terms: "15", ownerPhone: "", ownerName: "" });
  const act = useAction();
  const set = (k: keyof typeof form) => (v: string) => setForm((f) => ({ ...f, [k]: v }));

  const cols: Column<BusinessListRow>[] = [
    { key: "name", header: tr("biz.col.company"), render: (b) => <span className="strong">{b.name}</span> },
    { key: "sites", header: tr("biz.col.sites"), align: "right", render: (b) => b.sites },
    { key: "contracts", header: tr("biz.col.contracts"), render: (b) => tr("biz.activeCount", { n: b.activeContracts }) },
    { key: "value", header: tr("biz.col.monthly"), align: "right", render: (b) => <Money fils={b.monthlyValueFils} /> },
    {
      key: "unpaid",
      header: tr("biz.col.unpaid"),
      render: (b) =>
        b.unpaidFils > 0 ? (
          <span className={b.oldestDue && b.oldestDue < localToday() ? "text-bad" : undefined}>
            <Money fils={b.unpaidFils} />
            {b.oldestDue && ` · ${tr("biz.due", { date: fmt.plainDate(b.oldestDue) })}`}
          </span>
        ) : (
          "—"
        ),
    },
    { key: "renewal", header: tr("biz.col.renewal"), render: (b) => fmt.plainDate(b.renewal) },
  ];

  async function create() {
    const credit = form.credit.trim() ? toFils(form.credit) : 0;
    const terms = Number(form.terms);
    if (credit == null || credit < 0) {
      act.setError(tr("biz.creditInvalid"));
      return;
    }
    await act.run(
      () =>
        api.post<{ id: string }>("/v1/admin/businesses", {
          name: form.name.trim(),
          trn: form.trn.trim() || undefined,
          billingEmail: form.billingEmail.trim() || undefined,
          creditLimitFils: credit,
          paymentTermsDays: Number.isFinite(terms) ? Math.round(terms) : undefined,
          owner: { phone: form.ownerPhone.trim(), name: form.ownerName.trim() },
        }),
      async (b) => {
        setOpen(false);
        await reload();
        navigate(`/customers/business/${b.id}`);
      },
    );
  }

  return (
    <Card
      pad={false}
      title={tr("cu.tab.business")}
      actions={
        <button
          className="btn primary small"
          onClick={() => {
            act.setError(null);
            setForm({ name: "", trn: "", billingEmail: "", credit: "", terms: "15", ownerPhone: "", ownerName: "" });
            setOpen(true);
          }}
        >
          + {tr("biz.new")}
        </button>
      }
    >
      <ErrorText error={error} onRetry={() => void reload()} />
      <Table columns={cols} rows={list} loading={loading} rowKey={(b) => b.id} onRowClick={(b) => navigate(`/customers/business/${b.id}`)} maxHeight="70vh" />
      <Modal open={open} title={tr("biz.new")} onClose={() => setOpen(false)} onSubmit={create} busy={act.busy} error={act.error} submitLabel={tr("c.create")} width={620} submitDisabled={form.name.trim().length < 2 || !form.ownerPhone.trim() || !form.ownerName.trim()}>
        <FormGrid>
          <Field label={tr("biz.f.name")} className="span-all">
            <TextInput value={form.name} onChange={(e) => set("name")(e.target.value)} required />
          </Field>
          <Field label={tr("biz.f.taxId")}>
            <TextInput value={form.trn} onChange={(e) => set("trn")(e.target.value)} />
          </Field>
          <Field label={tr("biz.f.billingEmail")}>
            <TextInput type="email" value={form.billingEmail} onChange={(e) => set("billingEmail")(e.target.value)} />
          </Field>
          <Field label={tr("biz.f.creditLimit")}>
            <MoneyInput value={form.credit} onChange={set("credit")} />
          </Field>
          <Field label={tr("biz.f.terms")}>
            <TextInput type="number" min={0} max={120} value={form.terms} onChange={(e) => set("terms")(e.target.value)} />
          </Field>
          <Field label={tr("biz.f.ownerPhone")}>
            <TextInput type="tel" value={form.ownerPhone} placeholder="(310) 555-0123" onChange={(e) => set("ownerPhone")(e.target.value)} required />
          </Field>
          <Field label={tr("biz.f.ownerName")}>
            <TextInput value={form.ownerName} onChange={(e) => set("ownerName")(e.target.value)} required />
          </Field>
        </FormGrid>
      </Modal>
    </Card>
  );
}
