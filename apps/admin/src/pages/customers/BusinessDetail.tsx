import { useState } from "react";
import { Link, useParams } from "react-router";
import type { BusinessDetail, Contract, Invoice } from "../../api/types";
import { api } from "../../auth";
import { Checkbox, Chips, Field, FormGrid, MoneyInput, Select, TextArea, TextInput } from "../../components/Field";
import { PinPicker } from "../../components/MapView";
import { Modal } from "../../components/Modal";
import { ServiceSelect, useNames } from "../../components/pickers";
import { Table, type Column } from "../../components/Table";
import { Badge, Card, Empty, ErrorText, Kpi, Loading, Money, PageHeader, StatusBadge } from "../../components/ui";
import { useAction, useApi, useCatalog } from "../../hooks";
import { addDays, filsToInput, localToday, m2ToSqft, sqftToM2, toFils, useFmt } from "../../format";
import { useT, type StringKey } from "../../strings";
import { memberRole } from "./Customers";
import "../../styles/people.css";

type Site = BusinessDetail["sites"][number];
type Member = BusinessDetail["members"][number];
type Dialog = "edit" | "site" | "contract" | "member" | null;

/** Monday to Friday (0 = Sunday). */
const WEEKDAYS = [1, 2, 3, 4, 5];

export function BusinessDetailPage() {
  const { id = "" } = useParams();
  const tr = useT();
  const fmt = useFmt();
  const { service } = useNames();
  const { catalog } = useCatalog();
  const { data: b, loading, error, reload } = useApi<BusinessDetail>(`/v1/admin/businesses/${id}`);
  const [dialog, setDialog] = useState<Dialog>(null);
  const act = useAction();
  const rowAct = useAction();

  // Edit basics
  const [edit, setEdit] = useState({ name: "", trn: "", billingEmail: "", credit: "", terms: "" });
  // New site
  const [site, setSite] = useState({ name: "", line1: "", area: "", sqft: "", contactName: "", contactPhone: "", accessNotes: "" });
  const [pin, setPin] = useState<{ lat: number; lng: number } | null>(null);
  // New contract
  const [ct, setCt] = useState({ siteId: "", serviceId: "", description: "", startTime: "18:00", hours: "3", cleaners: "2", supplies: true, price: "", startsOn: localToday(), endsOn: addDays(localToday(), 364) });
  const [days, setDays] = useState<number[]>(WEEKDAYS);
  // Invite member
  const [mem, setMem] = useState({ phone: "", role: "site_manager" });
  const [memSites, setMemSites] = useState<string[]>([]);

  if (loading) return <div className="page"><Loading /></div>;
  if (!b) return <div className="page"><ErrorText error={error} onRetry={() => void reload()} /></div>;

  const siteName = (sid: string | null) => b.sites.find((s) => s.id === sid)?.name ?? "—";
  const businessServices = catalog?.services.filter((s) => s.category === "business" && s.active) ?? [];

  function open(d: Dialog) {
    act.setError(null);
    if (d === "edit") setEdit({ name: b!.name, trn: b!.trn ?? "", billingEmail: b!.billingEmail ?? "", credit: filsToInput(b!.creditLimitFils), terms: String(b!.paymentTermsDays) });
    if (d === "site") {
      setSite({ name: "", line1: "", area: "", sqft: "", contactName: "", contactPhone: "", accessNotes: "" });
      setPin(null);
    }
    if (d === "contract") {
      setCt((c) => ({ ...c, siteId: b!.sites[0]?.id ?? "", serviceId: c.serviceId || businessServices[0]?.id || "", description: "", price: "" }));
      setDays(WEEKDAYS);
    }
    if (d === "member") {
      setMem({ phone: "", role: "site_manager" });
      setMemSites([]);
    }
    setDialog(d);
  }

  async function submit() {
    const base = `/v1/admin/businesses/${id}`;
    const done = async () => {
      setDialog(null);
      await reload();
    };
    if (dialog === "edit") {
      const credit = toFils(edit.credit || "0");
      if (credit == null || credit < 0) return act.setError(tr("biz.creditInvalid"));
      await act.run(
        () =>
          api.patch(base, {
            name: edit.name.trim(),
            ...(edit.trn.trim() && { trn: edit.trn.trim() }),
            ...(edit.billingEmail.trim() && { billingEmail: edit.billingEmail.trim() }),
            creditLimitFils: credit,
            paymentTermsDays: Math.max(0, Math.round(Number(edit.terms) || 0)),
          }),
        done,
      );
    } else if (dialog === "site") {
      if (!pin) return act.setError(tr("biz.site.pinRequired"));
      const sqft = Number(site.sqft);
      await act.run(
        () =>
          api.post(`${base}/sites`, {
            name: site.name.trim(),
            address: { line1: site.line1.trim(), area: site.area.trim(), lat: pin.lat, lng: pin.lng, propertyType: "office", accessNotes: site.accessNotes.trim() || null },
            areaM2: site.sqft && sqft > 0 ? sqftToM2(sqft) : undefined,
            contactName: site.contactName.trim() || undefined,
            contactPhone: site.contactPhone.trim() || undefined,
          }),
        done,
      );
    } else if (dialog === "contract") {
      const price = toFils(ct.price);
      if (!price || price <= 0) return act.setError(tr("biz.ct.priceInvalid"));
      if (!days.length) return act.setError(tr("biz.ct.daysRequired"));
      if (ct.endsOn < ct.startsOn) return act.setError(tr("biz.ct.datesInvalid"));
      await act.run(
        () =>
          api.post(`${base}/contracts`, {
            siteId: ct.siteId,
            serviceId: ct.serviceId,
            description: ct.description.trim(),
            schedule: { days: [...days].sort(), startTime: ct.startTime, durationMin: Math.round(Number(ct.hours) * 60), cleaners: Math.round(Number(ct.cleaners)), bringSupplies: ct.supplies },
            visitPriceFils: price,
            startsOn: ct.startsOn,
            endsOn: ct.endsOn,
          }),
        done,
      );
    } else if (dialog === "member") {
      await act.run(() => api.post(`${base}/members`, { phone: mem.phone.trim(), role: mem.role, siteIds: mem.role === "site_manager" && memSites.length ? memSites : undefined }), done);
    }
  }

  const setContractStatus = (c: Contract, status: Contract["status"]) => void rowAct.run(() => api.patch(`/v1/admin/contracts/${c.id}`, { status }), () => reload());

  const siteCols: Column<Site>[] = [
    { key: "name", header: tr("biz.col.site"), render: (s) => <span className="strong">{s.name}</span> },
    { key: "addr", header: tr("biz.col.address"), wrap: true, render: (s) => <span className="small">{[s.address.line1, s.address.area].filter(Boolean).join(", ")}</span> },
    { key: "size", header: tr("biz.col.size"), align: "right", render: (s) => (s.areaM2 ? tr("biz.sqft", { n: fmt.num(m2ToSqft(s.areaM2)) }) : "—") },
    { key: "contact", header: tr("biz.col.contact"), render: (s) => (s.contactName || s.contactPhone ? `${s.contactName ?? ""} ${s.contactPhone ? fmt.phone(s.contactPhone) : ""}`.trim() : "—") },
    {
      key: "next",
      header: tr("biz.col.nextVisit"),
      render: (s) =>
        s.nextVisit ? (
          <Link to={`/bookings/${s.nextVisit.bookingId}`} className="row gap8">
            {fmt.dateTime(s.nextVisit.startAt)} <StatusBadge status={s.nextVisit.status} />
          </Link>
        ) : (
          "—"
        ),
    },
  ];

  const ctCols: Column<Contract>[] = [
    { key: "ref", header: tr("biz.col.ref"), render: (c) => <span className="strong">{c.ref}</span> },
    { key: "site", header: tr("biz.col.site"), render: (c) => siteName(c.siteId) },
    { key: "svc", header: tr("c.service"), render: (c) => service(c.serviceId) },
    { key: "desc", header: tr("biz.col.description"), wrap: true, render: (c) => <span className="small">{c.description}</span> },
    {
      key: "sched",
      header: tr("biz.col.schedule"),
      render: (c) => (
        <span className="small">
          {c.schedule.days.map((d) => tr(`day.${d}` as StringKey)).join(", ")} · {fmt.clock(c.schedule.startTime)} · {tr("c.cleanersHours", { cleaners: c.schedule.cleaners, hours: c.schedule.durationMin / 60 })}
        </span>
      ),
    },
    { key: "price", header: tr("biz.col.visitPrice"), align: "right", render: (c) => <Money fils={c.visitPriceFils} /> },
    { key: "dates", header: tr("biz.col.dates"), render: (c) => `${fmt.plainDate(c.startsOn)} – ${fmt.plainDate(c.endsOn)}` },
    { key: "status", header: tr("c.status"), render: (c) => <Badge tone={c.status === "active" ? "ok" : c.status === "paused" ? "warn" : "neutral"}>{tr(`biz.ct.status.${c.status}`)}</Badge> },
    {
      key: "act",
      header: "",
      render: (c) =>
        c.status === "ended" ? null : (
          <div className="row gap4">
            {c.status === "active" ? (
              <button className="btn ghost xs" disabled={rowAct.busy} onClick={() => setContractStatus(c, "paused")}>{tr("biz.ct.pause")}</button>
            ) : (
              <button className="btn ghost xs" disabled={rowAct.busy} onClick={() => setContractStatus(c, "active")}>{tr("biz.ct.resume")}</button>
            )}
            <button
              className="btn ghost xs"
              disabled={rowAct.busy}
              onClick={() => {
                if (window.confirm(tr("biz.ct.endConfirm", { ref: c.ref }))) setContractStatus(c, "ended");
              }}
            >
              {tr("biz.ct.end")}
            </button>
          </div>
        ),
    },
  ];

  const memCols: Column<Member>[] = [
    { key: "name", header: tr("c.name"), render: (m) => <span className="strong">{m.name ?? "—"}</span> },
    { key: "phone", header: tr("c.phone"), render: (m) => fmt.phone(m.phone) },
    { key: "role", header: tr("biz.col.role"), render: (m) => <Badge tone={m.role === "owner" ? "brand" : "neutral"}>{memberRole(tr, m.role)}</Badge> },
    { key: "sites", header: tr("biz.col.sites"), wrap: true, render: (m) => <span className="small">{m.siteIds.length ? m.siteIds.map(siteName).join(", ") : tr("biz.allSites")}</span> },
  ];

  const invCols: Column<Invoice>[] = [
    { key: "ref", header: tr("biz.col.invoice"), render: (i) => <span className="strong">{i.ref}</span> },
    { key: "period", header: tr("biz.col.period"), render: (i) => `${fmt.plainDate(i.periodStart)} – ${fmt.plainDate(i.periodEnd)}` },
    { key: "total", header: tr("c.total"), align: "right", render: (i) => <Money fils={i.totalFils} /> },
    { key: "due", header: tr("biz.col.due"), render: (i) => fmt.plainDate(i.dueOn) },
    {
      key: "status",
      header: tr("c.status"),
      render: (i) => {
        const late = i.status === "issued" && i.dueOn < localToday();
        return <Badge tone={i.status === "paid" ? "ok" : late ? "bad" : i.status === "void" ? "neutral" : "warn"}>{late ? tr("biz.inv.overdue") : tr(`biz.inv.${i.status}`)}</Badge>;
      },
    },
  ];

  const dialogTitle = { edit: tr("biz.editBasics"), site: tr("biz.addSite"), contract: tr("biz.newContract"), member: tr("biz.inviteMember") }[dialog ?? "edit"];
  const submitDisabled =
    dialog === "edit"
      ? edit.name.trim().length < 2
      : dialog === "site"
        ? !site.name.trim() || site.line1.trim().length < 3
        : dialog === "contract"
          ? !ct.siteId || !ct.serviceId || ct.description.trim().length < 3
          : dialog === "member"
            ? !mem.phone.trim()
            : false;

  return (
    <div className="page">
      <PageHeader
        back={{ to: "/customers?tab=business", label: tr("cu.tab.business") }}
        title={b.name}
        subtitle={[b.trn && `${tr("biz.f.taxId")} ${b.trn}`, b.billingEmail, tr("biz.termsLine", { days: b.paymentTermsDays, limit: fmt.money(b.creditLimitFils) })].filter(Boolean).join(" · ")}
        actions={
          <>
            <Link className="btn secondary small" to={`/bookings?businessId=${b.id}`}>{tr("biz.viewBookings")}</Link>
            <button className="btn secondary small" onClick={() => open("edit")}>{tr("biz.editBasics")}</button>
          </>
        }
      />

      <section className="grid kpis">
        <Kpi label={tr("biz.kpi.spend")} value={fmt.money(b.stats.monthSpendFils)} />
        <Kpi label={tr("biz.kpi.visits")} value={b.stats.visits} />
        <Kpi label={tr("biz.kpi.onTime")} value={fmt.pct(b.stats.onTimePct)} />
        <Kpi label={tr("biz.kpi.unpaid")} value={fmt.money(b.invoices.filter((i) => i.status === "issued").reduce((s, i) => s + i.totalFils, 0))} />
      </section>
      <ErrorText error={rowAct.error} />

      <Card pad={false} title={tr("biz.sites", { n: b.sites.length })} actions={<button className="btn primary small" onClick={() => open("site")}>+ {tr("biz.addSite")}</button>}>
        <Table columns={siteCols} rows={b.sites} rowKey={(s) => s.id} empty={<Empty title={tr("biz.noSites")} />} />
      </Card>

      <Card
        pad={false}
        title={tr("biz.contracts")}
        actions={
          <button className="btn primary small" onClick={() => open("contract")} disabled={!b.sites.length} title={!b.sites.length ? tr("biz.ct.needSite") : undefined}>
            + {tr("biz.newContract")}
          </button>
        }
      >
        <Table columns={ctCols} rows={b.contracts} rowKey={(c) => c.id} empty={<Empty title={tr("biz.noContracts")} />} />
      </Card>

      <div className="grid two">
        <Card pad={false} title={tr("biz.members")} actions={<button className="btn secondary small" onClick={() => open("member")}>+ {tr("biz.inviteMember")}</button>}>
          <Table columns={memCols} rows={b.members} rowKey={(m) => m.userId} empty={<Empty title={tr("biz.noMembers")} />} />
          {b.invites.length > 0 && (
            <div className="people-pad">
              <h3 className="section-title">{tr("biz.pendingInvites")}</h3>
              <div className="list">
                {b.invites.map((i, k) => (
                  <div key={k} className="list-item">
                    <div className="grow">
                      <div className="small strong">{fmt.phone(i.phone)}</div>
                      <div className="hint">{tr("biz.invitedOn", { date: fmt.date(i.createdAt) })}</div>
                    </div>
                    <Badge>{memberRole(tr, i.role)}</Badge>
                  </div>
                ))}
              </div>
            </div>
          )}
        </Card>

        <Card title={tr("biz.upcoming")}>
          {b.upcoming.length === 0 ? (
            <p className="muted small">{tr("biz.noUpcoming")}</p>
          ) : (
            <div className="list">
              {b.upcoming.map((u) => (
                <div key={u.id} className="list-item">
                  <div className="grow">
                    <Link to={`/bookings/${u.id}`} className="strong">#{u.ref}</Link>
                    <div className="hint">
                      {fmt.dateTime(u.startAt)} · {siteName(u.siteId)}
                    </div>
                  </div>
                  <StatusBadge status={u.status} />
                  <Money fils={u.totalFils} />
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      <Card pad={false} title={tr("biz.invoices")}>
        <Table columns={invCols} rows={b.invoices} rowKey={(i) => i.id} empty={<Empty title={tr("biz.noInvoices")} />} />
      </Card>

      <Modal open={dialog != null} title={dialogTitle} onClose={() => setDialog(null)} onSubmit={submit} busy={act.busy} error={act.error} width={dialog === "site" || dialog === "contract" ? 680 : 520} submitDisabled={submitDisabled}>
        {dialog === "edit" && (
          <FormGrid>
            <Field label={tr("biz.f.name")} className="span-all">
              <TextInput value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} />
            </Field>
            <Field label={tr("biz.f.taxId")}>
              <TextInput value={edit.trn} onChange={(e) => setEdit({ ...edit, trn: e.target.value })} />
            </Field>
            <Field label={tr("biz.f.billingEmail")}>
              <TextInput type="email" value={edit.billingEmail} onChange={(e) => setEdit({ ...edit, billingEmail: e.target.value })} />
            </Field>
            <Field label={tr("biz.f.creditLimit")}>
              <MoneyInput value={edit.credit} onChange={(v) => setEdit({ ...edit, credit: v })} />
            </Field>
            <Field label={tr("biz.f.terms")}>
              <TextInput type="number" min={0} max={120} value={edit.terms} onChange={(e) => setEdit({ ...edit, terms: e.target.value })} />
            </Field>
          </FormGrid>
        )}
        {dialog === "site" && (
          <FormGrid>
            <Field label={tr("biz.site.name")}>
              <TextInput value={site.name} placeholder={tr("biz.site.namePlaceholder")} onChange={(e) => setSite({ ...site, name: e.target.value })} />
            </Field>
            <Field label={tr("biz.site.sqft")}>
              <TextInput type="number" min={1} value={site.sqft} onChange={(e) => setSite({ ...site, sqft: e.target.value })} />
            </Field>
            <Field label={tr("biz.site.line1")} className="span-all">
              <TextInput value={site.line1} placeholder={tr("biz.site.line1Placeholder")} onChange={(e) => setSite({ ...site, line1: e.target.value })} />
            </Field>
            <Field label={tr("c.area")}>
              <TextInput value={site.area} onChange={(e) => setSite({ ...site, area: e.target.value })} />
            </Field>
            <Field label={tr("biz.site.access")}>
              <TextInput value={site.accessNotes} onChange={(e) => setSite({ ...site, accessNotes: e.target.value })} />
            </Field>
            <div className="span-all">
              <PinPicker lat={pin?.lat ?? null} lng={pin?.lng ?? null} onChange={(lat, lng) => setPin({ lat, lng })} height={240} />
            </div>
            <Field label={tr("biz.site.contactName")}>
              <TextInput value={site.contactName} onChange={(e) => setSite({ ...site, contactName: e.target.value })} />
            </Field>
            <Field label={tr("biz.site.contactPhone")}>
              <TextInput type="tel" value={site.contactPhone} placeholder="(310) 555-0123" onChange={(e) => setSite({ ...site, contactPhone: e.target.value })} />
            </Field>
          </FormGrid>
        )}
        {dialog === "contract" && (
          <FormGrid>
            <Field label={tr("biz.col.site")}>
              <Select value={ct.siteId} onChange={(e) => setCt({ ...ct, siteId: e.target.value })} options={b.sites.map((s) => ({ value: s.id, label: s.name }))} />
            </Field>
            <Field label={tr("c.service")}>
              <ServiceSelect value={ct.serviceId} onChange={(v) => setCt({ ...ct, serviceId: v })} services={businessServices.length ? businessServices : undefined} allLabel={tr("biz.ct.pickService")} />
            </Field>
            <Field label={tr("biz.col.description")} className="span-all">
              <TextArea value={ct.description} maxLength={300} placeholder={tr("biz.ct.descPlaceholder")} onChange={(e) => setCt({ ...ct, description: e.target.value })} />
            </Field>
            <Field label={tr("biz.ct.days")} className="span-all">
              <Chips multiple value={days} onChange={setDays} options={[0, 1, 2, 3, 4, 5, 6].map((d) => ({ value: d, label: tr(`day.${d}` as StringKey) }))} />
            </Field>
            <Field label={tr("biz.ct.startTime")}>
              <TextInput type="time" step={1800} value={ct.startTime} onChange={(e) => setCt({ ...ct, startTime: e.target.value })} />
            </Field>
            <Field label={tr("biz.ct.hours")}>
              <TextInput type="number" min={1} max={12} step={0.5} value={ct.hours} onChange={(e) => setCt({ ...ct, hours: e.target.value })} />
            </Field>
            <Field label={tr("biz.ct.cleaners")}>
              <TextInput type="number" min={1} max={10} value={ct.cleaners} onChange={(e) => setCt({ ...ct, cleaners: e.target.value })} />
            </Field>
            <Field label={tr("biz.col.visitPrice")} hint={tr("biz.ct.priceHint")}>
              <MoneyInput value={ct.price} onChange={(v) => setCt({ ...ct, price: v })} />
            </Field>
            <Field label={tr("biz.ct.startsOn")}>
              <TextInput type="date" value={ct.startsOn} onChange={(e) => setCt({ ...ct, startsOn: e.target.value })} />
            </Field>
            <Field label={tr("biz.ct.endsOn")}>
              <TextInput type="date" value={ct.endsOn} onChange={(e) => setCt({ ...ct, endsOn: e.target.value })} />
            </Field>
            <div className="span-all">
              <Checkbox checked={ct.supplies} onChange={(v) => setCt({ ...ct, supplies: v })} label={tr("biz.ct.supplies")} />
            </div>
          </FormGrid>
        )}
        {dialog === "member" && (
          <>
            <Field label={tr("c.phone")}>
              <TextInput type="tel" value={mem.phone} placeholder="(310) 555-0123" onChange={(e) => setMem({ ...mem, phone: e.target.value })} />
            </Field>
            <Field label={tr("biz.col.role")} hint={tr("biz.roleHint")}>
              <Select value={mem.role} onChange={(e) => setMem({ ...mem, role: e.target.value })} options={["owner", "site_manager", "billing"].map((r) => ({ value: r, label: memberRole(tr, r) }))} />
            </Field>
            {mem.role === "site_manager" && b.sites.length > 0 && (
              <Field label={tr("biz.col.sites")}>
                <Chips multiple value={memSites} onChange={setMemSites} options={b.sites.map((s) => ({ value: s.id, label: s.name }))} />
              </Field>
            )}
          </>
        )}
      </Modal>
    </div>
  );
}
