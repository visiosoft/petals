import { useEffect, useMemo, useState } from "react";
import { api } from "../auth";
import type { Addon, Quote, Service, SettingsMap, TimeRule, Zone } from "../api/types";
import { ChecklistEditor, type ChecklistRoom } from "../components/ChecklistEditor";
import { Checkbox, Chips, Field, FormGrid, MoneyInput, Radio, Select, TextArea, TextInput } from "../components/Field";
import { PinPicker } from "../components/MapView";
import { Modal } from "../components/Modal";
import { Table, type Column } from "../components/Table";
import { useNames } from "../components/pickers";
import { Icon } from "../components/Icon";
import { Badge, Card, ErrorText, Loading, Money, Notice, PageHeader } from "../components/ui";
import { addDays, bpsToPct, filsToInput, kmToMilesInput, localIso, localToday, milesInputToKm, pctToBps, toFils, useFmt } from "../format";
import { refreshCatalog, useAction, useApi, useCatalog, usePermission } from "../hooks";
import { useLocale } from "../locale";
import { useT, type StringKey, type Tr } from "../strings";
import { SettingsForm } from "./config/SettingsForm";
import "../styles/config.css";

const int = (s: string): number | null => {
  const n = Number(s);
  return s.trim() !== "" && Number.isInteger(n) ? n : null;
};
const num = (s: string): number | null => {
  const n = Number(s);
  return s.trim() !== "" && Number.isFinite(n) ? n : null;
};
const dayLabel = (tr: Tr, d: number) => tr(`day.${d}` as StringKey);
const pctText = (bps: number) => `${bps > 0 ? "+" : bps < 0 ? "−" : ""}${Math.abs(bps) / 100}%`;

export function PricingPage() {
  const tr = useT();
  const { can } = usePermission();
  const canEdit = can("pricing.edit");
  const { catalog, error } = useCatalog();
  const { name } = useNames();
  const fmt = useFmt();
  const settings = useApi<SettingsMap>("/v1/admin/settings");
  const [selected, setSelected] = useState<string | null>(null);

  useEffect(() => {
    if (!selected && catalog?.services[0]) setSelected(catalog.services[0].id);
  }, [catalog, selected]);

  const service = catalog?.services.find((s) => s.id === selected) ?? null;
  const groups: ["home" | "business", StringKey][] = [
    ["home", "pr.home"],
    ["business", "pr.business"],
  ];

  return (
    <div className="page">
      <PageHeader title={tr("pr.title")} subtitle={tr("pr.notice")} />
      {!canEdit && <Notice tone="warn">{tr("pr.readOnly")}</Notice>}
      <ErrorText error={error} onRetry={() => void refreshCatalog()} />
      {!catalog ? (
        <Loading />
      ) : (
        <>
          <div className="split side-left">
            <Card title={tr("pr.services")}>
              {groups.map(([cat, label]) => (
                <div key={cat} className="stack gap4">
                  <p className="section-title">{tr(label)}</p>
                  <div className="svc-list">
                    {catalog.services
                      .filter((s) => s.category === cat)
                      .map((s) => (
                        <button key={s.id} className={`svc-item${s.id === selected ? " on" : ""}`} onClick={() => setSelected(s.id)}>
                          <span className="grow">{name(s)}</span>
                          <Badge tone={s.active ? "ok" : "neutral"}>{s.active ? tr("pr.live") : tr("pr.hidden")}</Badge>
                        </button>
                      ))}
                  </div>
                </div>
              ))}
              {canEdit && (
                <button className={`btn secondary small${selected === "new" ? " on" : ""}`} onClick={() => setSelected("new")}>
                  <Icon name="plus" size={16} />{tr("pr.newService")}
                </button>
              )}
            </Card>

            <div className="stack">
              {selected === "new" ? (
                <ServiceForm key="new" service={null} canEdit={canEdit} onSaved={(id) => setSelected(id)} />
              ) : service ? (
                <>
                  <ServiceForm key={service.id} service={service} canEdit={canEdit} onSaved={(id) => setSelected(id)} />
                  <AddonsCard service={service} canEdit={canEdit} />
                  <RulesCard service={service} rules={catalog.timeRules} canEdit={canEdit} />
                  <PreviewCard key={`p-${service.id}`} service={service} />
                </>
              ) : (
                <Card>
                  <p className="muted">{tr("pr.selectService")}</p>
                </Card>
              )}
            </div>
          </div>

          <div className="grid two">
            <Card title={tr("pr.plans")}>
              <p className="muted small">{tr("pr.plansHint")}</p>
              {settings.data ? (
                <SettingsForm
                  settingsKey="plans"
                  value={settings.data.plans}
                  canEdit={canEdit}
                  cols={3}
                  onSaved={(v) => settings.setData({ ...settings.data!, plans: v })}
                  fields={[
                    { name: "weeklyBps", label: `${tr("freq.weekly")} · ${tr("pr.discountPct")}`, kind: "pct" },
                    { name: "biweeklyBps", label: `${tr("freq.biweekly")} · ${tr("pr.discountPct")}`, kind: "pct" },
                    { name: "monthlyBps", label: `${tr("freq.monthly")} · ${tr("pr.discountPct")}`, kind: "pct" },
                  ]}
                />
              ) : (
                <>
                  <ErrorText error={settings.error} onRetry={() => void settings.reload()} />
                  {settings.loading && <Loading />}
                </>
              )}
            </Card>
            <Card title={tr("pr.slots")}>
              {settings.data ? (
                <>
                  <p className="muted small">
                    {tr("pr.slotsSummary", { step: settings.data.slots.stepMinutes, first: fmt.clock(settings.data.slots.firstStart), last: fmt.clock(settings.data.slots.lastStart) })}
                  </p>
                  <SettingsForm
                    settingsKey="slots"
                    value={settings.data.slots}
                    canEdit={canEdit}
                    cols={3}
                    onSaved={(v) => settings.setData({ ...settings.data!, slots: v })}
                    fields={[
                      { name: "firstStart", label: tr("pr.firstStart"), kind: "time" },
                      { name: "lastStart", label: tr("pr.lastStart"), kind: "time" },
                      { name: "stepMinutes", label: tr("pr.step"), kind: "int" },
                    ]}
                  />
                </>
              ) : (
                settings.loading && <Loading />
              )}
            </Card>
          </div>

          <Card title={tr("pr.size")}>
            <p className="muted small">{tr("pr.sizeHint")}</p>
            {settings.data ? (
              <SettingsForm
                settingsKey="sizePricing"
                value={settings.data.sizePricing}
                canEdit={canEdit}
                cols={3}
                onSaved={(v) => settings.setData({ ...settings.data!, sizePricing: v })}
                fields={[
                  { name: "includedBathrooms", label: tr("pr.includedBathrooms"), kind: "int" },
                  { name: "extraBathroomFils", label: tr("pr.extraBathroom"), kind: "money" },
                  { name: "includedSqft", label: tr("pr.includedSqft"), kind: "int" },
                  { name: "stepSqft", label: tr("pr.stepSqft"), kind: "int" },
                  { name: "stepFils", label: tr("pr.stepPrice"), kind: "money" },
                ]}
              />
            ) : (
              settings.loading && <Loading />
            )}
          </Card>

          <ZonesCard zones={catalog.zones} canEdit={canEdit} />
        </>
      )}
    </div>
  );
}

// ── Service basics ───────────────────────────────────────────────────────────
interface SvcForm {
  checklist: ChecklistRoom[];
  slug: string;
  category: "home" | "business";
  nameEn: string;
  nameEs: string;
  descriptionEn: string;
  descriptionEs: string;
  pricingModel: "hourly" | "per_unit";
  rate: string;
  supplies: string;
  minHours: string;
  maxHours: string;
  maxCleaners: string;
  partnerPay: string;
  partnerSharePct: string;
  unitLabelEn: string;
  unitLabelEs: string;
  minutesPerUnit: string;
  active: boolean;
  sortOrder: string;
}

function toSvcForm(s: Service | null): SvcForm {
  return {
    slug: s?.slug ?? "",
    category: s?.category ?? "home",
    nameEn: s?.nameEn ?? "",
    nameEs: s?.nameEs ?? "",
    descriptionEn: s?.descriptionEn ?? "",
    descriptionEs: s?.descriptionEs ?? "",
    pricingModel: s?.pricingModel ?? "hourly",
    rate: filsToInput(s?.rateFils ?? null),
    supplies: filsToInput(s?.suppliesPerHourFils ?? 0),
    minHours: String(s?.minHours ?? 2),
    maxHours: String(s?.maxHours ?? 8),
    maxCleaners: String(s?.maxCleaners ?? 4),
    partnerPay: filsToInput(s?.partnerPayFils ?? 0),
    partnerSharePct: bpsToPct(s?.partnerShareBps ?? 6000),
    unitLabelEn: s?.unitLabelEn ?? "",
    unitLabelEs: s?.unitLabelEs ?? "",
    minutesPerUnit: s?.minutesPerUnit != null ? String(s.minutesPerUnit) : "",
    active: s?.active ?? true,
    sortOrder: String(s?.sortOrder ?? 0),
    checklist: s?.checklist ?? [],
  };
}

function ServiceForm({ service, canEdit, onSaved }: { service: Service | null; canEdit: boolean; onSaved: (id: string) => void }) {
  const tr = useT();
  const { name } = useNames();
  const act = useAction();
  const [f, setF] = useState<SvcForm>(() => toSvcForm(service));
  const [saved, setSaved] = useState(false);
  const set = <K extends keyof SvcForm>(k: K, v: SvcForm[K]) => setF((s) => ({ ...s, [k]: v }));
  const perUnit = f.pricingModel === "per_unit";

  async function save() {
    setSaved(false);
    const rateFils = toFils(f.rate);
    const suppliesPerHourFils = toFils(f.supplies || "0");
    const minHours = int(f.minHours);
    const maxHours = int(f.maxHours);
    const maxCleaners = int(f.maxCleaners);
    const partnerPayFils = toFils(f.partnerPay || "0");
    const partnerShareBps = pctToBps(f.partnerSharePct || "0");
    const sortOrder = int(f.sortOrder || "0");
    const minutesPerUnit = perUnit ? int(f.minutesPerUnit) : null;
    if (!/^[a-z0-9-]+$/.test(f.slug)) return act.setError(tr("pr.slugHint"));
    if (!f.nameEn.trim() || !f.nameEs.trim()) return act.setError(tr("pr.namesRequired"));
    if (!rateFils || rateFils <= 0 || suppliesPerHourFils == null || !minHours || !maxHours || !maxCleaners || partnerPayFils == null || partnerShareBps == null || sortOrder == null || (perUnit && !minutesPerUnit)) {
      return act.setError(tr("pr.checkNumbers"));
    }
    const body = {
      slug: f.slug,
      category: f.category,
      nameEn: f.nameEn.trim(),
      nameEs: f.nameEs.trim(),
      descriptionEn: f.descriptionEn,
      descriptionEs: f.descriptionEs,
      pricingModel: f.pricingModel,
      rateFils,
      unitLabelEn: perUnit ? f.unitLabelEn || null : service?.unitLabelEn ?? null,
      unitLabelEs: perUnit ? f.unitLabelEs || null : service?.unitLabelEs ?? null,
      minutesPerUnit: perUnit ? minutesPerUnit : service?.minutesPerUnit ?? null,
      suppliesPerHourFils,
      minHours,
      maxHours,
      maxCleaners,
      partnerPayFils,
      partnerShareBps,
      checklist: f.checklist,
      active: f.active,
      sortOrder,
    };
    await act.run(
      () => (service ? api.put<Service>(`/v1/admin/services/${service.id}`, body) : api.post<Service>("/v1/admin/services", body)),
      async (row) => {
        await refreshCatalog();
        setSaved(true);
        onSaved(row.id);
      },
    );
  }

  return (
    <Card title={service ? tr("pr.basics", { name: name(service) }) : tr("pr.newServiceTitle")}>
      <form
        className="stack gap12"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <fieldset disabled={!canEdit} className="plain-fieldset">
          <FormGrid cols={3}>
            <Field label={tr("pr.nameEn")}>
              <TextInput value={f.nameEn} onChange={(e) => set("nameEn", e.target.value)} />
            </Field>
            <Field label={tr("pr.nameEs")}>
              <TextInput value={f.nameEs} onChange={(e) => set("nameEs", e.target.value)} />
            </Field>
            <Field label={tr("pr.slug")} hint={tr("pr.slugHint")}>
              <TextInput value={f.slug} onChange={(e) => set("slug", e.target.value.toLowerCase())} />
            </Field>
            <Field label={tr("pr.category")}>
              <Select
                value={f.category}
                onChange={(e) => set("category", e.target.value as SvcForm["category"])}
                options={[
                  { value: "home", label: tr("pr.home") },
                  { value: "business", label: tr("pr.business") },
                ]}
              />
            </Field>
            <Field label={tr("pr.model")}>
              <Select
                value={f.pricingModel}
                onChange={(e) => set("pricingModel", e.target.value as SvcForm["pricingModel"])}
                options={[
                  { value: "hourly", label: tr("pr.hourly") },
                  { value: "per_unit", label: tr("pr.perUnit") },
                ]}
              />
            </Field>
            <Field label={perUnit ? tr("pr.ratePerUnit") : tr("pr.ratePerHour")}>
              <MoneyInput value={f.rate} onChange={(v) => set("rate", v)} />
            </Field>
            {perUnit ? (
              <>
                <Field label={tr("pr.unitLabelEn")}>
                  <TextInput value={f.unitLabelEn} onChange={(e) => set("unitLabelEn", e.target.value)} />
                </Field>
                <Field label={tr("pr.unitLabelEs")}>
                  <TextInput value={f.unitLabelEs} onChange={(e) => set("unitLabelEs", e.target.value)} />
                </Field>
                <Field label={tr("pr.minutesPerUnit")}>
                  <TextInput inputMode="numeric" value={f.minutesPerUnit} onChange={(e) => set("minutesPerUnit", e.target.value)} />
                </Field>
                <Field label={tr("pr.partnerShare")}>
                  <TextInput inputMode="decimal" value={f.partnerSharePct} onChange={(e) => set("partnerSharePct", e.target.value)} />
                </Field>
              </>
            ) : (
              <>
                <Field label={tr("pr.suppliesPerHour")}>
                  <MoneyInput value={f.supplies} onChange={(v) => set("supplies", v)} />
                </Field>
                <Field label={tr("pr.partnerPay")}>
                  <MoneyInput value={f.partnerPay} onChange={(v) => set("partnerPay", v)} />
                </Field>
                <Field label={tr("pr.minHours")}>
                  <TextInput inputMode="numeric" value={f.minHours} onChange={(e) => set("minHours", e.target.value)} />
                </Field>
                <Field label={tr("pr.maxHours")}>
                  <TextInput inputMode="numeric" value={f.maxHours} onChange={(e) => set("maxHours", e.target.value)} />
                </Field>
                <Field label={tr("pr.maxCleaners")}>
                  <TextInput inputMode="numeric" value={f.maxCleaners} onChange={(e) => set("maxCleaners", e.target.value)} />
                </Field>
              </>
            )}
            <Field label={tr("pr.sortOrder")}>
              <TextInput inputMode="numeric" value={f.sortOrder} onChange={(e) => set("sortOrder", e.target.value)} />
            </Field>
            <Field label={tr("pr.descEn")} className="span-all">
              <TextArea rows={2} value={f.descriptionEn} onChange={(e) => set("descriptionEn", e.target.value)} />
            </Field>
            <Field label={tr("pr.descEs")} className="span-all">
              <TextArea rows={2} value={f.descriptionEs} onChange={(e) => set("descriptionEs", e.target.value)} />
            </Field>
          </FormGrid>
          <ChecklistEditor value={f.checklist} onChange={(v) => set("checklist", v)} canEdit={canEdit} />
          <Checkbox checked={f.active} onChange={(v) => set("active", v)} label={tr("pr.activeLabel")} disabled={!canEdit} />
        </fieldset>
        <ErrorText error={act.error} />
        {canEdit && (
          <div className="row gap8">
            <button className="btn primary" disabled={act.busy}>
              {act.busy ? tr("c.saving") : service ? tr("pr.saveService") : tr("pr.createService")}
            </button>
            {saved && <span className="badge ok">{tr("c.saved")}</span>}
          </div>
        )}
      </form>
    </Card>
  );
}

// ── Add-ons ──────────────────────────────────────────────────────────────────
function AddonsCard({ service, canEdit }: { service: Service; canEdit: boolean }) {
  const tr = useT();
  const { name } = useNames();
  const [editing, setEditing] = useState<Addon | "new" | null>(null);
  const cols: Column<Addon>[] = [
    { key: "name", header: tr("pr.addon"), render: (a) => <span className="strong">{name(a)}</span> },
    { key: "price", header: tr("pr.price"), align: "right", render: (a) => <Money fils={a.priceFils} /> },
    { key: "time", header: tr("pr.extraTime"), align: "right", render: (a) => `+${tr("c.minutes", { n: a.extraMinutes })}` },
    { key: "share", header: tr("pr.partnerShareCol"), align: "right", render: (a) => <Money fils={a.partnerShareFils} /> },
    { key: "flags", header: tr("c.status"), render: (a) => (
        <span className="row gap4">
          <Badge tone={a.active ? "ok" : "neutral"}>{a.active ? tr("c.active") : tr("c.inactive")}</Badge>
          {a.onSiteOnly && <Badge tone="info">{tr("pr.onSiteBadge")}</Badge>}
        </span>
      ) },
    ...(canEdit ? [{ key: "edit", header: "", align: "right" as const, render: (a: Addon) => <button className="btn ghost xs" onClick={() => setEditing(a)}>{tr("c.edit")}</button> }] : []),
  ];
  return (
    <Card title={tr("pr.addons")} actions={canEdit && <button className="btn secondary small" onClick={() => setEditing("new")}><Icon name="plus" size={16} />{tr("pr.addAddon")}</button>}>
      <Table columns={cols} rows={[...service.addons].sort((a, b) => a.sortOrder - b.sortOrder)} rowKey={(a) => a.id} empty={<p className="muted small">{tr("pr.noAddons")}</p>} compact />
      {editing && <AddonDialog service={service} addon={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
    </Card>
  );
}

function AddonDialog({ service, addon, onClose }: { service: Service; addon: Addon | null; onClose: () => void }) {
  const tr = useT();
  const act = useAction();
  const [f, setF] = useState({
    nameEn: addon?.nameEn ?? "",
    nameEs: addon?.nameEs ?? "",
    price: filsToInput(addon?.priceFils ?? null),
    extraMinutes: String(addon?.extraMinutes ?? 0),
    share: filsToInput(addon?.partnerShareFils ?? 0),
    onSiteOnly: addon?.onSiteOnly ?? false,
    active: addon?.active ?? true,
    sortOrder: String(addon?.sortOrder ?? 0),
  });
  const set = (k: keyof typeof f, v: string | boolean) => setF((s) => ({ ...s, [k]: v }));

  async function submit() {
    const priceFils = toFils(f.price);
    const partnerShareFils = toFils(f.share || "0");
    const extraMinutes = int(f.extraMinutes || "0");
    const sortOrder = int(f.sortOrder || "0");
    if (!f.nameEn.trim() || !f.nameEs.trim()) return act.setError(tr("pr.namesRequired"));
    if (priceFils == null || priceFils < 0 || partnerShareFils == null || extraMinutes == null || sortOrder == null) return act.setError(tr("pr.checkNumbers"));
    const body = { serviceId: service.id, nameEn: f.nameEn.trim(), nameEs: f.nameEs.trim(), priceFils, extraMinutes, partnerShareFils, onSiteOnly: f.onSiteOnly, active: f.active, sortOrder };
    await act.run(
      () => (addon ? api.put(`/v1/admin/addons/${addon.id}`, body) : api.post("/v1/admin/addons", body)),
      async () => {
        await refreshCatalog();
        onClose();
      },
    );
  }

  return (
    <Modal open title={addon ? tr("pr.editAddon") : tr("pr.newAddon")} onClose={onClose} onSubmit={submit} busy={act.busy} error={act.error}>
      <FormGrid cols={2}>
        <Field label={tr("pr.nameEn")}>
          <TextInput value={f.nameEn} onChange={(e) => set("nameEn", e.target.value)} />
        </Field>
        <Field label={tr("pr.nameEs")}>
          <TextInput value={f.nameEs} onChange={(e) => set("nameEs", e.target.value)} />
        </Field>
        <Field label={tr("pr.price")}>
          <MoneyInput value={f.price} onChange={(v) => set("price", v)} />
        </Field>
        <Field label={tr("pr.extraMinutes")}>
          <TextInput inputMode="numeric" value={f.extraMinutes} onChange={(e) => set("extraMinutes", e.target.value)} />
        </Field>
        <Field label={tr("pr.partnerShareAmount")}>
          <MoneyInput value={f.share} onChange={(v) => set("share", v)} />
        </Field>
        <Field label={tr("pr.sortOrder")}>
          <TextInput inputMode="numeric" value={f.sortOrder} onChange={(e) => set("sortOrder", e.target.value)} />
        </Field>
      </FormGrid>
      <Checkbox checked={f.onSiteOnly} onChange={(v) => set("onSiteOnly", v)} label={tr("pr.onSiteOnly")} />
      <Checkbox checked={f.active} onChange={(v) => set("active", v)} label={tr("c.active")} />
    </Modal>
  );
}

// ── Time rules ───────────────────────────────────────────────────────────────
function RulesCard({ service, rules, canEdit }: { service: Service; rules: TimeRule[]; canEdit: boolean }) {
  const tr = useT();
  const fmt = useFmtPlain();
  const { clock } = useFmt();
  const [editing, setEditing] = useState<TimeRule | "new" | null>(null);
  const [deleting, setDeleting] = useState<TimeRule | null>(null);
  const act = useAction();
  const mine = rules.filter((r) => r.serviceId === service.id || r.serviceId == null);

  const cols: Column<TimeRule>[] = [
    { key: "name", header: tr("pr.rule"), render: (r) => <span className="strong">{r.name}</span> },
    {
      key: "when",
      header: tr("pr.when"),
      wrap: true,
      render: (r) => (
        <span>
          {r.days.length ? [...r.days].sort().map((d) => dayLabel(tr, d)).join(", ") : tr("pr.everyDay")} · {clock(r.startTime)}–{clock(r.endTime)}
          {(r.seasonFrom || r.seasonTo) && (
            <span className="muted small">
              {" "}
              · {tr("pr.season")} {fmt(r.seasonFrom)}–{fmt(r.seasonTo)}
            </span>
          )}
        </span>
      ),
    },
    { key: "pct", header: tr("pr.change"), align: "right", render: (r) => <Badge tone={r.pctBps < 0 ? "ok" : "warn"}>{pctText(r.pctBps)}</Badge> },
    { key: "scope", header: tr("pr.appliesTo"), render: (r) => (r.serviceId ? tr("pr.thisService") : tr("pr.allServicesRule")) },
    { key: "on", header: tr("c.status"), render: (r) => <Badge tone={r.active ? "ok" : "neutral"}>{r.active ? tr("c.on") : tr("c.off")}</Badge> },
    ...(canEdit
      ? [
          {
            key: "edit",
            header: "",
            align: "right" as const,
            render: (r: TimeRule) => (
              <span className="row gap4">
                <button className="btn ghost xs" onClick={() => setEditing(r)}>
                  {tr("c.edit")}
                </button>
                <button className="btn ghost xs" onClick={() => setDeleting(r)}>
                  {tr("c.delete")}
                </button>
              </span>
            ),
          },
        ]
      : []),
  ];

  return (
    <Card title={tr("pr.timeRules")} actions={canEdit && <button className="btn secondary small" onClick={() => setEditing("new")}><Icon name="plus" size={16} />{tr("pr.addRule")}</button>}>
      <Table columns={cols} rows={mine} rowKey={(r) => r.id} empty={<p className="muted small">{tr("pr.noRules")}</p>} compact />
      {editing && <RuleDialog service={service} rule={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
      {deleting && (
        <Modal
          open
          title={tr("pr.deleteRule")}
          onClose={() => setDeleting(null)}
          danger
          submitLabel={tr("c.delete")}
          busy={act.busy}
          error={act.error}
          onSubmit={() =>
            act.run(
              () => api.del(`/v1/admin/time-rules/${deleting.id}`),
              async () => {
                await refreshCatalog();
                setDeleting(null);
              },
            )
          }
        >
          <p>{tr("pr.deleteRuleConfirm", { name: deleting.name })}</p>
        </Modal>
      )}
    </Card>
  );
}

function useFmtPlain() {
  const { locale } = useLocale();
  return (d: string | null) =>
    d ? new Intl.DateTimeFormat(locale === "es" ? "es-US" : "en-US", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${d}T00:00:00Z`)) : "…";
}

function RuleDialog({ service, rule, onClose }: { service: Service; rule: TimeRule | null; onClose: () => void }) {
  const tr = useT();
  const act = useAction();
  const [f, setF] = useState({
    name: rule?.name ?? "",
    scope: rule ? (rule.serviceId ? "service" : "all") : "service",
    days: rule?.days ?? [],
    startTime: rule?.startTime ?? "12:00",
    endTime: rule?.endTime ?? "16:00",
    pct: rule ? String(rule.pctBps / 100) : "-10",
    seasonFrom: rule?.seasonFrom ?? "",
    seasonTo: rule?.seasonTo ?? "",
    active: rule?.active ?? true,
  });

  async function submit() {
    const pctBps = pctToBps(f.pct);
    if (!f.name.trim()) return act.setError(tr("pr.ruleNameRequired"));
    if (pctBps == null || pctBps < -9000 || pctBps > 10000) return act.setError(tr("pr.pctHint"));
    if (!/^\d\d:\d\d$/.test(f.startTime) || !/^\d\d:\d\d$/.test(f.endTime) || f.startTime >= f.endTime) return act.setError(tr("pr.timesInvalid"));
    const body = {
      serviceId: f.scope === "all" ? null : service.id,
      name: f.name.trim(),
      days: f.days,
      startTime: f.startTime,
      endTime: f.endTime,
      pctBps,
      seasonFrom: f.seasonFrom || null,
      seasonTo: f.seasonTo || null,
      active: f.active,
    };
    await act.run(
      () => (rule ? api.put(`/v1/admin/time-rules/${rule.id}`, body) : api.post("/v1/admin/time-rules", body)),
      async () => {
        await refreshCatalog();
        onClose();
      },
    );
  }

  return (
    <Modal open width={580} title={rule ? tr("pr.editRule") : tr("pr.newRule")} onClose={onClose} onSubmit={submit} busy={act.busy} error={act.error}>
      <Field label={tr("pr.ruleName")}>
        <TextInput value={f.name} maxLength={60} onChange={(e) => setF((s) => ({ ...s, name: e.target.value }))} />
      </Field>
      <div className="row gap16 wrap">
        <Radio name="scope" checked={f.scope === "service"} onChange={() => setF((s) => ({ ...s, scope: "service" }))} label={tr("pr.thisService")} />
        <Radio name="scope" checked={f.scope === "all"} onChange={() => setF((s) => ({ ...s, scope: "all" }))} label={tr("pr.allServicesRule")} />
      </div>
      <Field label={tr("pr.days")} hint={tr("pr.daysHint")}>
        <Chips multiple options={[0, 1, 2, 3, 4, 5, 6].map((d) => ({ value: d, label: dayLabel(tr, d) }))} value={f.days} onChange={(v) => setF((s) => ({ ...s, days: v }))} />
      </Field>
      <FormGrid cols={3}>
        <Field label={tr("pr.start")}>
          <TextInput type="time" value={f.startTime} onChange={(e) => setF((s) => ({ ...s, startTime: e.target.value }))} />
        </Field>
        <Field label={tr("pr.end")}>
          <TextInput type="time" value={f.endTime} onChange={(e) => setF((s) => ({ ...s, endTime: e.target.value }))} />
        </Field>
        <Field label={tr("pr.pctChange")} hint={tr("pr.pctHint")}>
          <TextInput inputMode="decimal" value={f.pct} onChange={(e) => setF((s) => ({ ...s, pct: e.target.value }))} />
        </Field>
        <Field label={tr("pr.seasonFrom")} hint={tr("c.optional")}>
          <TextInput type="date" value={f.seasonFrom} onChange={(e) => setF((s) => ({ ...s, seasonFrom: e.target.value }))} />
        </Field>
        <Field label={tr("pr.seasonTo")} hint={tr("c.optional")}>
          <TextInput type="date" value={f.seasonTo} onChange={(e) => setF((s) => ({ ...s, seasonTo: e.target.value }))} />
        </Field>
      </FormGrid>
      <Checkbox checked={f.active} onChange={(v) => setF((s) => ({ ...s, active: v }))} label={tr("c.active")} />
    </Modal>
  );
}

// ── Price preview (server quote, saved prices) ───────────────────────────────
function PreviewCard({ service }: { service: Service }) {
  const tr = useT();
  const { err } = useLocale();
  const { name } = useNames();
  const perUnit = service.pricingModel === "per_unit";
  const [cleaners, setCleaners] = useState(1);
  const [hours, setHours] = useState(service.minHours);
  const [units, setUnits] = useState(1);
  const [supplies, setSupplies] = useState(false);
  const [addonIds, setAddonIds] = useState<string[]>([]);
  const [frequency, setFrequency] = useState<"once" | "weekly" | "biweekly" | "monthly">("once");
  const [date, setDate] = useState(addDays(localToday(), 1));
  const [time, setTime] = useState("10:00");
  const [quote, setQuote] = useState<Quote | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const hourOptions = useMemo(() => {
    const out: number[] = [];
    for (let h = service.minHours; h <= service.maxHours; h += 0.5) out.push(h);
    return out;
  }, [service.minHours, service.maxHours]);
  const activeAddons = service.addons.filter((a) => a.active && !a.onSiteOnly);

  useEffect(() => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d\d:\d\d$/.test(time)) return;
    const id = window.setTimeout(() => {
      setBusy(true);
      api
        .post<Quote>("/v1/admin/quote", {
          serviceId: service.id,
          ...(perUnit ? { units } : { cleaners, durationMin: Math.round(hours * 60), bringSupplies: supplies }),
          addonIds,
          startAt: localIso(date, time),
          frequency,
        })
        .then((q) => {
          setQuote(q);
          setError(null);
        })
        .catch((e) => setError(err(e)))
        .finally(() => setBusy(false));
    }, 350);
    return () => window.clearTimeout(id);
  }, [service.id, perUnit, cleaners, hours, units, supplies, addonIds, frequency, date, time, err]);

  return (
    <Card title={tr("pr.preview")} actions={busy && <span className="spinner" aria-hidden />}>
      <p className="muted small">{tr("pr.previewHint", { service: name(service) })}</p>
      <div className="split">
        <div className="stack gap12">
          <FormGrid cols={3}>
            {perUnit ? (
              <Field label={tr("pr.units")}>
                <TextInput inputMode="numeric" value={String(units)} onChange={(e) => setUnits(Math.max(1, Math.min(50, Number(e.target.value) || 1)))} />
              </Field>
            ) : (
              <>
                <Field label={tr("pr.cleaners")}>
                  <Select
                    value={String(cleaners)}
                    onChange={(e) => setCleaners(Number(e.target.value))}
                    options={Array.from({ length: service.maxCleaners }, (_, i) => ({ value: String(i + 1), label: String(i + 1) }))}
                  />
                </Field>
                <Field label={tr("pr.hours")}>
                  <Select value={String(hours)} onChange={(e) => setHours(Number(e.target.value))} options={hourOptions.map((h) => ({ value: String(h), label: tr("c.hours", { n: h }) }))} />
                </Field>
              </>
            )}
            <Field label={tr("pr.frequency")}>
              <Select
                value={frequency}
                onChange={(e) => setFrequency(e.target.value as typeof frequency)}
                options={[
                  { value: "once", label: tr("pr.once") },
                  { value: "weekly", label: tr("freq.weekly") },
                  { value: "biweekly", label: tr("freq.biweekly") },
                  { value: "monthly", label: tr("freq.monthly") },
                ]}
              />
            </Field>
            <Field label={tr("c.date")}>
              <TextInput type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            </Field>
            <Field label={tr("c.time")}>
              <TextInput type="time" value={time} onChange={(e) => setTime(e.target.value)} />
            </Field>
          </FormGrid>
          {!perUnit && <Checkbox checked={supplies} onChange={setSupplies} label={tr("pr.supplies")} />}
          {activeAddons.length > 0 && (
            <Chips multiple options={activeAddons.map((a) => ({ value: a.id, label: name(a) }))} value={addonIds} onChange={setAddonIds} />
          )}
        </div>
        <div className="preview-box">
          <ErrorText error={error} />
          {quote && (
            <div className="price-lines">
              {quote.lines.map((l, i) => (
                <div key={i} className={`line${l.kind === "discount" ? " discount" : ""}`}>
                  <span>{l.label}</span>
                  <Money fils={l.amountFils} />
                </div>
              ))}
              <div className="line">
                <span>{tr("pr.subtotal")}</span>
                <Money fils={quote.subtotalFils} />
              </div>
              {quote.vatFils !== 0 && (
                <div className="line">
                  <span>{tr("pr.tax")}</span>
                  <Money fils={quote.vatFils} />
                </div>
              )}
              <div className="line total">
                <span>{tr("pr.customerPays")}</span>
                <Money fils={quote.totalFils} />
              </div>
            </div>
          )}
        </div>
      </div>
    </Card>
  );
}

// ── Zones ────────────────────────────────────────────────────────────────────
function ZonesCard({ zones, canEdit }: { zones: Zone[]; canEdit: boolean }) {
  const tr = useT();
  const { name } = useNames();
  const [editing, setEditing] = useState<Zone | "new" | null>(null);
  const cols: Column<Zone>[] = [
    { key: "name", header: tr("c.zone"), render: (z) => <span className="strong">{name(z)}</span> },
    { key: "slug", header: tr("pr.slug"), render: (z) => <span className="mono">{z.slug}</span> },
    { key: "loc", header: `${tr("c.lat")}, ${tr("c.lng")}`, render: (z) => <span className="mono">{z.lat.toFixed(4)}, {z.lng.toFixed(4)}</span> },
    { key: "radius", header: tr("pr.radius"), align: "right", render: (z) => kmToMilesInput(z.radiusKm) },
    { key: "active", header: tr("c.status"), render: (z) => <Badge tone={z.active ? "ok" : "neutral"}>{z.active ? tr("pr.live") : tr("pr.hidden")}</Badge> },
    ...(canEdit ? [{ key: "edit", header: "", align: "right" as const, render: (z: Zone) => <button className="btn ghost xs" onClick={() => setEditing(z)}>{tr("c.edit")}</button> }] : []),
  ];
  return (
    <Card
      title={tr("pr.zones")}
      actions={
        <>
          <span className="muted small">{tr("pr.zonesSummary", { n: zones.filter((z) => z.active).length })}</span>
          {canEdit && (
            <button className="btn secondary small" onClick={() => setEditing("new")}>
              <Icon name="plus" size={16} />{tr("pr.addZone")}
            </button>
          )}
        </>
      }
    >
      <Table columns={cols} rows={zones} rowKey={(z) => z.id} compact maxHeight={420} />
      {editing && <ZoneDialog zone={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
    </Card>
  );
}

function ZoneDialog({ zone, onClose }: { zone: Zone | null; onClose: () => void }) {
  const tr = useT();
  const act = useAction();
  const [f, setF] = useState({
    nameEn: zone?.nameEn ?? "",
    nameEs: zone?.nameEs ?? "",
    slug: zone?.slug ?? "",
    lat: zone ? String(zone.lat) : "",
    lng: zone ? String(zone.lng) : "",
    radius: zone ? kmToMilesInput(zone.radiusKm) : "3",
    active: zone?.active ?? true,
  });
  const set = (k: keyof typeof f, v: string | boolean) => setF((s) => ({ ...s, [k]: v }));

  async function submit() {
    const lat = num(f.lat);
    const lng = num(f.lng);
    const radiusMi = num(f.radius);
    if (!f.nameEn.trim() || !f.nameEs.trim()) return act.setError(tr("pr.namesRequired"));
    if (!/^[a-z0-9-]+$/.test(f.slug)) return act.setError(tr("pr.slugHint"));
    if (lat == null || lng == null || radiusMi == null || radiusMi <= 0) return act.setError(tr("pr.checkNumbers"));
    const body = { slug: f.slug, nameEn: f.nameEn.trim(), nameEs: f.nameEs.trim(), lat, lng, radiusKm: milesInputToKm(f.radius, zone?.radiusKm), active: f.active };
    await act.run(
      () => (zone ? api.put(`/v1/admin/zones/${zone.id}`, body) : api.post("/v1/admin/zones", body)),
      async () => {
        await refreshCatalog();
        onClose();
      },
    );
  }

  return (
    <Modal open width={620} title={zone ? tr("pr.editZone") : tr("pr.newZone")} onClose={onClose} onSubmit={submit} busy={act.busy} error={act.error}>
      <FormGrid cols={3}>
        <Field label={tr("pr.nameEn")}>
          <TextInput value={f.nameEn} onChange={(e) => set("nameEn", e.target.value)} />
        </Field>
        <Field label={tr("pr.nameEs")}>
          <TextInput value={f.nameEs} onChange={(e) => set("nameEs", e.target.value)} />
        </Field>
        <Field label={tr("pr.slug")}>
          <TextInput value={f.slug} onChange={(e) => set("slug", e.target.value.toLowerCase())} />
        </Field>
        <Field label={tr("c.lat")}>
          <TextInput inputMode="decimal" value={f.lat} onChange={(e) => set("lat", e.target.value)} />
        </Field>
        <Field label={tr("c.lng")}>
          <TextInput inputMode="decimal" value={f.lng} onChange={(e) => set("lng", e.target.value)} />
        </Field>
        <Field label={tr("pr.radius")}>
          <TextInput inputMode="decimal" value={f.radius} onChange={(e) => set("radius", e.target.value)} />
        </Field>
      </FormGrid>
      <PinPicker
        lat={num(f.lat)}
        lng={num(f.lng)}
        onChange={(lat, lng) => setF((s) => ({ ...s, lat: String(lat), lng: String(lng) }))}
      />
      <Checkbox checked={f.active} onChange={(v) => set("active", v)} label={tr("c.active")} />
    </Modal>
  );
}
