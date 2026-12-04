import { useEffect, useState } from "react";
import { Link } from "react-router";
import { api } from "../auth";
import type { Broadcast, Promotion } from "../api/types";
import { Checkbox, Chips, Field, FormGrid, MoneyInput, Radio, Select, TextArea, TextInput } from "../components/Field";
import { Modal } from "../components/Modal";
import { Table, type Column } from "../components/Table";
import { useNames } from "../components/pickers";
import { Icon } from "../components/Icon";
import { Badge, Card, ErrorText, Notice, PageHeader, type Tone } from "../components/ui";
import { addDays, bpsToPct, localIso, localParts, localToday, filsToInput, pctToBps, toFils, useFmt } from "../format";
import { useAction, useApi, useCatalog, usePermission } from "../hooks";
import { useLocale } from "../locale";
import { useT, type StringKey } from "../strings";
import "../styles/config.css";

type PromoStatus = "live" | "scheduled" | "ended" | "off";

function promoStatus(p: Promotion, now = Date.now()): PromoStatus {
  if (!p.active) return "off";
  if (p.validFrom && Date.parse(p.validFrom) > now) return "scheduled";
  if (p.validTo && Date.parse(p.validTo) < now) return "ended";
  if (p.totalLimit != null && p.usedCount >= p.totalLimit) return "ended";
  return "live";
}
const STATUS_TONE: Record<PromoStatus, Tone> = { live: "ok", scheduled: "info", ended: "neutral", off: "neutral" };

export function PromotionsPage() {
  const tr = useT();
  const fmt = useFmt();
  const { can } = usePermission();
  const canEdit = can("pricing.edit");
  const { service } = useNames();
  const promos = useApi<Promotion[]>("/v1/admin/promotions");
  const [editing, setEditing] = useState<Promotion | "new" | null>(null);

  const offer = (p: Promotion) => (p.type === "percent" ? tr("promo.pctOff", { pct: bpsToPct(p.percentBps ?? 0) }) : tr("promo.amountOff", { amount: fmt.money(p.amountFils ?? 0) }));
  const dates = (p: Promotion) =>
    !p.validFrom && !p.validTo ? tr("promo.alwaysOn") : `${p.validFrom ? fmt.date(p.validFrom) : "…"} – ${p.validTo ? fmt.date(p.validTo) : "…"}`;

  const cols: Column<Promotion>[] = [
    { key: "code", header: tr("promo.code"), render: (p) => <span className="mono strong">{p.code}</span> },
    {
      key: "offer",
      header: tr("promo.offer"),
      wrap: true,
      render: (p) => (
        <div>
          <div className="strong">{offer(p)}</div>
          <div className="muted small">{p.description}</div>
        </div>
      ),
    },
    { key: "applies", header: tr("promo.appliesTo"), render: (p) => (p.serviceId ? service(p.serviceId) : tr("c.allServices")) },
    { key: "dates", header: tr("promo.dates"), render: dates },
    { key: "used", header: tr("promo.used"), align: "right", render: (p) => fmt.num(p.usedCount) },
    {
      key: "limit",
      header: tr("promo.limit"),
      wrap: true,
      render: (p) => (
        <div className="small">
          <div>{p.totalLimit != null ? tr("promo.totalOf", { n: fmt.num(p.totalLimit) }) : tr("promo.noTotalLimit")}</div>
          <div className="muted">
            {tr("promo.perCustomer", { n: p.perCustomerLimit })}
            {p.firstBookingOnly && ` · ${tr("promo.newCustomers")}`}
          </div>
        </div>
      ),
    },
    {
      key: "status",
      header: tr("c.status"),
      render: (p) => {
        const s = promoStatus(p);
        return <Badge tone={STATUS_TONE[s]} dot={s === "live"}>{tr(`promo.status.${s}` as StringKey)}</Badge>;
      },
    },
    ...(canEdit ? [{ key: "edit", header: "", align: "right" as const, render: (p: Promotion) => <button className="btn ghost xs" onClick={() => setEditing(p)}>{tr("c.edit")}</button> }] : []),
  ];

  return (
    <div className="page">
      <PageHeader
        title={tr("promo.title")}
        actions={
          canEdit && (
            <>
              <button className="btn secondary" onClick={() => setEditing("new")}>
                <Icon name="plus" size={16} />{tr("promo.addCoupon")}
              </button>
              <button className="btn primary" onClick={() => document.getElementById("new-broadcast")?.scrollIntoView({ behavior: "smooth" })}>
                <Icon name="plus" size={16} />{tr("promo.addBroadcast")}
              </button>
            </>
          )
        }
      />
      {!canEdit && <Notice tone="warn">{tr("promo.readOnly")}</Notice>}

      <Card title={tr("promo.coupons")} actions={<Link to="/settings?tab=referral" className="small strong">{tr("promo.referralLink")}</Link>}>
        <ErrorText error={promos.error} onRetry={() => void promos.reload()} />
        <Table columns={cols} rows={promos.data} loading={promos.loading} rowKey={(p) => p.id} empty={<p className="muted small">{tr("promo.noCoupons")}</p>} maxHeight={520} />
      </Card>

      <Broadcasts canEdit={canEdit} />

      {editing && <CouponDialog promo={editing === "new" ? null : editing} onClose={() => setEditing(null)} onSaved={() => void promos.reload()} />}
    </div>
  );
}

// ── Coupon dialog ────────────────────────────────────────────────────────────
function CouponDialog({ promo, onClose, onSaved }: { promo: Promotion | null; onClose: () => void; onSaved: () => void }) {
  const tr = useT();
  const act = useAction();
  const { catalog } = useCatalog();
  const { name } = useNames();
  const [f, setF] = useState({
    code: promo?.code ?? "",
    description: promo?.description ?? "",
    type: promo?.type ?? ("percent" as "percent" | "fixed"),
    pct: bpsToPct(promo?.percentBps ?? null),
    amount: filsToInput(promo?.amountFils ?? null),
    serviceId: promo?.serviceId ?? "",
    firstBookingOnly: promo?.firstBookingOnly ?? false,
    perCustomerLimit: String(promo?.perCustomerLimit ?? 1),
    totalLimit: promo?.totalLimit != null ? String(promo.totalLimit) : "",
    validFrom: promo?.validFrom ? localParts(promo.validFrom).date : "",
    validTo: promo?.validTo ? localParts(promo.validTo).date : "",
    active: promo?.active ?? true,
  });
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((s) => ({ ...s, [k]: v }));

  async function submit() {
    const code = f.code.trim().toUpperCase();
    if (code.length < 3) return act.setError(tr("promo.codeHint"));
    if (!f.description.trim()) return act.setError(tr("promo.descriptionRequired"));
    const percentBps = f.type === "percent" ? pctToBps(f.pct) : null;
    const amountFils = f.type === "fixed" ? toFils(f.amount) : null;
    if (f.type === "percent" && (percentBps == null || percentBps <= 0 || percentBps > 10000)) return act.setError(tr("promo.pctInvalid"));
    if (f.type === "fixed" && (amountFils == null || amountFils <= 0)) return act.setError(tr("promo.amountInvalid"));
    const perCustomerLimit = Number(f.perCustomerLimit);
    const totalLimit = f.totalLimit.trim() ? Number(f.totalLimit) : null;
    if (!Number.isInteger(perCustomerLimit) || perCustomerLimit < 1 || (totalLimit != null && (!Number.isInteger(totalLimit) || totalLimit < 1))) return act.setError(tr("promo.limitInvalid"));
    if (f.validFrom && f.validTo && f.validFrom > f.validTo) return act.setError(tr("promo.datesInvalid"));
    const body = {
      code,
      description: f.description.trim(),
      type: f.type,
      percentBps,
      amountFils,
      serviceId: f.serviceId || null,
      firstBookingOnly: f.firstBookingOnly,
      perCustomerLimit,
      totalLimit,
      validFrom: f.validFrom ? localIso(f.validFrom, "00:00") : null,
      validTo: f.validTo ? localIso(f.validTo, "23:59") : null,
      active: f.active,
    };
    await act.run(
      () => (promo ? api.put(`/v1/admin/promotions/${promo.id}`, body) : api.post("/v1/admin/promotions", body)),
      () => {
        onSaved();
        onClose();
      },
    );
  }

  return (
    <Modal open width={620} title={promo ? tr("promo.editCoupon") : tr("promo.newCoupon")} onClose={onClose} onSubmit={submit} busy={act.busy} error={act.error}>
      <FormGrid cols={2}>
        <Field label={tr("promo.code")} hint={tr("promo.codeHint")}>
          <TextInput value={f.code} maxLength={30} className="mono" onChange={(e) => set("code", e.target.value.toUpperCase().replace(/\s/g, ""))} />
        </Field>
        <Field label={tr("promo.appliesTo")}>
          <Select value={f.serviceId} onChange={(e) => set("serviceId", e.target.value)} placeholder={tr("c.allServices")} options={(catalog?.services ?? []).map((s) => ({ value: s.id, label: name(s) }))} />
        </Field>
        <Field label={tr("promo.description")} hint={tr("promo.descriptionHint")} className="span-all">
          <TextInput value={f.description} maxLength={200} onChange={(e) => set("description", e.target.value)} />
        </Field>
      </FormGrid>
      <div className="row gap16 wrap">
        <Radio name="ptype" checked={f.type === "percent"} onChange={() => set("type", "percent")} label={tr("promo.typePercent")} />
        <Radio name="ptype" checked={f.type === "fixed"} onChange={() => set("type", "fixed")} label={tr("promo.typeFixed")} />
      </div>
      <FormGrid cols={2}>
        {f.type === "percent" ? (
          <Field label={tr("promo.percent")} hint={tr("promo.percentHint")}>
            <TextInput inputMode="decimal" value={f.pct} onChange={(e) => set("pct", e.target.value)} />
          </Field>
        ) : (
          <Field label={tr("c.amount")}>
            <MoneyInput value={f.amount} onChange={(v) => set("amount", v)} />
          </Field>
        )}
        <Field label={tr("promo.perCustomerLimit")}>
          <TextInput inputMode="numeric" value={f.perCustomerLimit} onChange={(e) => set("perCustomerLimit", e.target.value)} />
        </Field>
        <Field label={tr("promo.totalLimit")} hint={tr("promo.totalLimitHint")}>
          <TextInput inputMode="numeric" value={f.totalLimit} onChange={(e) => set("totalLimit", e.target.value)} />
        </Field>
        <div />
        <Field label={tr("promo.validFrom")} hint={tr("c.optional")}>
          <TextInput type="date" value={f.validFrom} onChange={(e) => set("validFrom", e.target.value)} />
        </Field>
        <Field label={tr("promo.validTo")} hint={tr("c.optional")}>
          <TextInput type="date" value={f.validTo} onChange={(e) => set("validTo", e.target.value)} />
        </Field>
      </FormGrid>
      <Checkbox checked={f.firstBookingOnly} onChange={(v) => set("firstBookingOnly", v)} label={tr("promo.firstOnly")} />
      <Checkbox checked={f.active} onChange={(v) => set("active", v)} label={tr("c.active")} />
    </Modal>
  );
}

// ── Broadcasts ───────────────────────────────────────────────────────────────
function Broadcasts({ canEdit }: { canEdit: boolean }) {
  const tr = useT();
  const fmt = useFmt();
  const { err } = useLocale();
  const { name, catalog } = useNames();
  const history = useApi<Broadcast[]>("/v1/admin/broadcasts");
  const act = useAction();
  const [channel, setChannel] = useState<"push" | "sms">("push");
  const [role, setRole] = useState<"customer" | "partner">("customer");
  const [zoneIds, setZoneIds] = useState<string[]>([]);
  const [inactiveDays, setInactiveDays] = useState("");
  const [title, setTitle] = useState("");
  const [msgEn, setMsgEn] = useState("");
  const [msgEs, setMsgEs] = useState("");
  const [later, setLater] = useState(false);
  const [date, setDate] = useState(addDays(localToday(), 1));
  const [time, setTime] = useState("10:00");
  const [count, setCount] = useState<number | null>(null);
  const [countErr, setCountErr] = useState<string | null>(null);
  const [counting, setCounting] = useState(false);
  const [done, setDone] = useState(false);

  const days = role === "customer" && inactiveDays.trim() ? Number(inactiveDays) : undefined;
  const audience = { role, ...(zoneIds.length ? { zoneIds } : {}), ...(days && Number.isInteger(days) && days >= 1 && days <= 365 ? { inactiveDays: days } : {}) };
  const audienceKey = JSON.stringify(audience);

  useEffect(() => {
    setCounting(true);
    const id = window.setTimeout(() => {
      api
        .post<{ count: number }>("/v1/admin/broadcasts/audience", JSON.parse(audienceKey))
        .then((r) => {
          setCount(r.count);
          setCountErr(null);
        })
        .catch((e) => setCountErr(err(e)))
        .finally(() => setCounting(false));
    }, 400);
    return () => window.clearTimeout(id);
  }, [audienceKey, err]);

  async function submit() {
    setDone(false);
    if (msgEn.trim().length < 3 || msgEs.trim().length < 3) return act.setError(tr("promo.bc.tooShort"));
    if (days != null && (!Number.isInteger(days) || days < 1 || days > 365)) return act.setError(tr("promo.bc.inactiveInvalid"));
    const body = {
      channel,
      audience,
      ...(channel === "push" && title.trim() ? { title: title.trim() } : {}),
      messageEn: msgEn.trim(),
      messageEs: msgEs.trim(),
      ...(later ? { scheduledAt: localIso(date, time) } : {}),
    };
    await act.run(
      () => api.post<Broadcast>("/v1/admin/broadcasts", body),
      async () => {
        setDone(true);
        setMsgEn("");
        setMsgEs("");
        setTitle("");
        await history.reload();
      },
    );
  }

  const audienceText = (b: Broadcast) => {
    const parts = [b.audience.role === "partner" ? tr("promo.bc.partners") : tr("promo.bc.customers")];
    if (b.audience.zoneIds?.length) parts.push(b.audience.zoneIds.length <= 2 ? b.audience.zoneIds.map((z) => name(catalog?.zones.find((x) => x.id === z))).join(", ") : tr("promo.bc.zonesSummary", { n: b.audience.zoneIds.length }));
    if (b.audience.inactiveDays) parts.push(tr("promo.bc.inactiveSummary", { n: b.audience.inactiveDays }));
    return parts.join(" · ");
  };

  const cols: Column<Broadcast>[] = [
    { key: "when", header: tr("promo.bc.scheduled"), render: (b) => fmt.dateTime(b.scheduledAt) },
    { key: "channel", header: tr("promo.bc.channel"), render: (b) => <Badge tone="brand">{b.channel === "sms" ? tr("promo.bc.sms") : tr("promo.bc.push")}</Badge> },
    { key: "aud", header: tr("promo.bc.audience"), wrap: true, render: audienceText },
    { key: "msg", header: tr("promo.bc.message"), wrap: true, render: (b) => <span className="small">{b.messageEn}</span> },
    { key: "sent", header: tr("c.status"), render: (b) => (b.sentAt ? <Badge tone="ok">{tr("promo.bc.sentOn", { time: fmt.dateTime(b.sentAt) })}</Badge> : <Badge tone="info">{tr("promo.bc.pending")}</Badge>) },
    { key: "n", header: tr("promo.bc.recipients"), align: "right", render: (b) => (b.recipientCount != null ? fmt.num(b.recipientCount) : "—") },
  ];

  return (
    <>
      <div className="split wide-side" id="new-broadcast">
        <Card title={tr("promo.bc.new")}>
          <form
            className="stack gap12"
            onSubmit={(e) => {
              e.preventDefault();
              void submit();
            }}
          >
            <fieldset disabled={!canEdit} className="plain-fieldset">
              <Field label={tr("promo.bc.channel")}>
                <Chips options={[{ value: "push" as const, label: tr("promo.bc.push") }, { value: "sms" as const, label: tr("promo.bc.sms") }]} value={[channel]} onChange={(v) => v[0] && setChannel(v[0])} />
              </Field>
              <Field label={tr("promo.bc.audience")}>
                <Chips options={[{ value: "customer" as const, label: tr("promo.bc.customers") }, { value: "partner" as const, label: tr("promo.bc.partners") }]} value={[role]} onChange={(v) => v[0] && setRole(v[0])} />
              </Field>
              <Field label={tr("promo.bc.zones")} hint={tr("promo.bc.zonesHint")}>
                <Chips multiple options={(catalog?.zones ?? []).filter((z) => z.active).map((z) => ({ value: z.id, label: name(z) }))} value={zoneIds} onChange={setZoneIds} />
              </Field>
              {role === "customer" && (
                <Field label={tr("promo.bc.inactiveDays")} hint={tr("promo.bc.inactiveHint")}>
                  <TextInput inputMode="numeric" value={inactiveDays} onChange={(e) => setInactiveDays(e.target.value.replace(/\D/g, ""))} style={{ maxWidth: 160 }} />
                </Field>
              )}
              <Notice tone="brand">
                {counting ? tr("promo.bc.counting") : countErr ? countErr : tr("promo.bc.count", { n: fmt.num(count ?? 0) })}
              </Notice>
              {channel === "push" && (
                <Field label={tr("promo.bc.title")} hint={`${title.length}/60`}>
                  <TextInput value={title} maxLength={60} placeholder="Petals Cleaning" onChange={(e) => setTitle(e.target.value)} />
                </Field>
              )}
              <Field label={tr("promo.bc.msgEn")} hint={`${msgEn.length}/500`}>
                <TextArea value={msgEn} maxLength={500} onChange={(e) => setMsgEn(e.target.value)} />
              </Field>
              <Field label={tr("promo.bc.msgEs")} hint={`${msgEs.length}/500`}>
                <TextArea value={msgEs} maxLength={500} onChange={(e) => setMsgEs(e.target.value)} />
              </Field>
              {channel === "sms" && <p className="hint">{tr("promo.bc.smsNote")}</p>}
              <div className="row gap16 wrap">
                <Radio name="when" checked={!later} onChange={() => setLater(false)} label={tr("promo.bc.now")} />
                <Radio name="when" checked={later} onChange={() => setLater(true)} label={tr("promo.bc.later")} />
              </div>
              {later && (
                <FormGrid cols={2}>
                  <Field label={tr("c.date")}>
                    <TextInput type="date" value={date} onChange={(e) => setDate(e.target.value)} />
                  </Field>
                  <Field label={tr("c.time")}>
                    <TextInput type="time" value={time} onChange={(e) => setTime(e.target.value)} />
                  </Field>
                </FormGrid>
              )}
            </fieldset>
            <ErrorText error={act.error} />
            {done && <Notice tone="ok">{tr("promo.bc.sent")}</Notice>}
            {canEdit && (
              <div className="row gap8">
                <button className="btn primary" disabled={act.busy}>
                  {act.busy ? tr("c.saving") : later ? tr("promo.bc.submitLater") : tr("promo.bc.submitNow")}
                </button>
              </div>
            )}
          </form>
        </Card>
        <Card title={tr("promo.bc.preview")}>
          <div className="lock-screen">
            <div className="lock-time">{fmt.clock(later && time ? time : "10:00")}</div>
            {[
              ["EN", msgEn],
              ["ES", msgEs],
            ].map(([lang, msg]) => (
              <div key={lang} className="lock-note">
                <div className="app">
                  {channel === "sms" ? tr("promo.bc.sms") : "Petals Cleaning"}
                  <span className="lang">{lang}</span>
                </div>
                {channel === "push" && <div className="strong">{title.trim() || "Petals Cleaning"}</div>}
                <div>{channel === "sms" ? `Petals: ${msg || "…"}` : msg || "…"}</div>
              </div>
            ))}
          </div>
        </Card>
      </div>

      <Card title={tr("promo.bc.history")}>
        <ErrorText error={history.error} onRetry={() => void history.reload()} />
        <Table columns={cols} rows={history.data} loading={history.loading} rowKey={(b) => b.id} empty={<p className="muted small">{tr("promo.bc.noHistory")}</p>} maxHeight={480} />
      </Card>
    </>
  );
}
