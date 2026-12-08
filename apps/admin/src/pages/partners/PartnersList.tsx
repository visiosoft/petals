import { useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router";
import type { PartnerListRow } from "../../api/types";
import { Table, type Column } from "../../components/Table";
import { Avatar, Badge, Empty, ErrorText, Notice, PageHeader, Tabs } from "../../components/ui";
import { Icon } from "../../components/Icon";
import { CardGrid, FilterButton, SearchField, ViewToggle, type ViewMode } from "../../components/ListKit";
import { CardGridSkeleton } from "../../components/Skeleton";
import { AdvancedFilter, OptionList, type FilterCategory } from "../../components/SlideOver";
import { useNames } from "../../components/pickers";
import { useAction, useApi, usePermission, qs } from "../../hooks";
import { Field, FormGrid, Select, TextInput } from "../../components/Field";
import { Modal } from "../../components/Modal";
import { useFmt } from "../../format";
import { useT } from "../../strings";
import { api } from "../../auth";
import { PartnerStatusBadge, docLabel, tierLabel } from "./shared";
import "../../styles/people.css";

type Filter = "all" | "queue" | "suspended" | "expiring";
const FILTERS: Filter[] = ["all", "queue", "suspended", "expiring"];

function AddPartnerDialog({ onClose, onAdded }: { onClose: () => void; onAdded: (id: string) => void }) {
  const tr = useT();
  const act = useAction();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [locale, setLocale] = useState("en");
  const submit = () => void act.run(() => api.post<{ id: string }>("/v1/admin/partners", { name: name.trim(), phone, locale }), (r) => onAdded(r.id));

  return (
    <Modal open title={tr("pt.add")} onClose={onClose} onSubmit={submit} submitLabel={tr("pt.add")} busy={act.busy} error={act.error} submitDisabled={!name.trim() || phone.replace(/\D/g, "").length < 10}>
      <Notice tone="info">{tr("pt.addHelp")}</Notice>
      <FormGrid cols={1}>
        <Field label={tr("c.name")}>
          <TextInput value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label={tr("c.phone")}>
          <TextInput type="tel" placeholder="(310) 555-0123" value={phone} onChange={(e) => setPhone(e.target.value)} />
        </Field>
        <Field label={tr("pt.addLanguage")}>
          <Select value={locale} onChange={(e) => setLocale(e.target.value)} options={[{ value: "en", label: "English" }, { value: "es", label: "Español" }]} />
        </Field>
      </FormGrid>
    </Modal>
  );
}

export function PartnersPage() {
  const tr = useT();
  const fmt = useFmt();
  const navigate = useNavigate();
  const { zone } = useNames();
  const go = (p: PartnerListRow) => (p.applicationStatus === "submitted" && tab === "queue" ? `/partners/${p.id}/review` : `/partners/${p.id}`);
  const [params, setParams] = useSearchParams();
  const tab = (FILTERS.includes(params.get("tab") as Filter) ? params.get("tab") : "all") as Filter;
  const [search, setSearch] = useState(params.get("q") ?? "");
  const [q, setQ] = useState(search);

  useEffect(() => {
    const id = window.setTimeout(() => setQ(search.trim()), 300);
    return () => window.clearTimeout(id);
  }, [search]);

  const { data: all, loading, error, reload } = useApi<PartnerListRow[]>(`/v1/admin/partners${qs({ filter: tab, q })}`);
  const view: ViewMode = params.get("view") === "cards" ? "cards" : "list";

  // Advanced filter (applied to the loaded rows in the browser).
  const canAdd = usePermission().can("partners.approve");
  const [adding, setAdding] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);
  const empty = { zones: [] as string[], tiers: [] as string[], avail: [] as string[], skills: [] as string[] };
  const [applied, setApplied] = useState(empty);
  const [draft, setDraft] = useState(empty);
  const appliedCount = [applied.zones, applied.tiers, applied.avail, applied.skills].filter((a) => a.length).length;
  const data = useMemo(
    () =>
      all?.filter(
        (p) =>
          (!applied.zones.length || p.zoneIds.some((z) => applied.zones.includes(z))) &&
          (!applied.tiers.length || applied.tiers.includes(p.tier)) &&
          (!applied.avail.length || applied.avail.includes(p.online ? "online" : "offline")) &&
          (!applied.skills.length || p.skills.some((x) => applied.skills.includes(x))),
      ),
    [all, applied],
  );
  const skillOptions = useMemo(() => [...new Set((all ?? []).flatMap((p) => p.skills))].sort(), [all]);
  const { name, catalog } = useNames();
  const categories: FilterCategory[] = [
    { key: "zone", label: tr("ui.filter.cat.zone"), icon: "map-pin", count: draft.zones.length, content: <OptionList name="zone" options={(catalog?.zones ?? []).map((z) => ({ value: z.id, label: name(z) }))} value={draft.zones} onChange={(v) => setDraft({ ...draft, zones: v })} /> },
    { key: "tier", label: tr("ui.filter.cat.tier"), icon: "star", count: draft.tiers.length, content: <OptionList name="tier" options={["bronze", "silver", "gold"].map((x) => ({ value: x, label: tierLabel(tr, x) }))} value={draft.tiers} onChange={(v) => setDraft({ ...draft, tiers: v })} /> },
    { key: "avail", label: tr("ui.filter.cat.availability"), icon: "zap", count: draft.avail.length, content: <OptionList name="avail" options={[{ value: "online", label: tr("ui.avail.online") }, { value: "offline", label: tr("ui.avail.offline") }]} value={draft.avail} onChange={(v) => setDraft({ ...draft, avail: v })} /> },
    { key: "skill", label: tr("ui.filter.cat.skill"), icon: "clipboard", count: draft.skills.length, content: <OptionList name="skill" options={skillOptions.map((x) => ({ value: x, label: x }))} value={draft.skills} onChange={(v) => setDraft({ ...draft, skills: v })} /> },
  ];

  // Tab counts (one cheap request per filter, without the search).
  const [counts, setCounts] = useState<Partial<Record<Filter, number>>>({});
  useEffect(() => {
    let live = true;
    void Promise.all(FILTERS.map((f) => api.get<PartnerListRow[]>(`/v1/admin/partners?filter=${f}`).then((r) => [f, r.length] as const).catch(() => [f, undefined] as const))).then((out) => {
      if (live) setCounts(Object.fromEntries(out));
    });
    return () => {
      live = false;
    };
  }, []);

  const columns: Column<PartnerListRow>[] = [
    {
      key: "name",
      header: tr("pt.col.partner"),
      render: (p) => (
        <div className="cell-person">
          <Avatar name={p.name} size={32} />
          <div>
            <div className="strong">{p.name ?? tr("pt.noName")}</div>
            <div className="hint">{p.code}</div>
          </div>
        </div>
      ),
    },
    { key: "phone", header: tr("c.phone"), render: (p) => fmt.phone(p.phone) },
    { key: "status", header: tr("c.status"), render: (p) => <PartnerStatusBadge status={p.status} application={p.applicationStatus} /> },
    { key: "tier", header: tr("pt.col.tier"), render: (p) => tierLabel(tr, p.tier) },
    { key: "skills", header: tr("pt.col.skills"), wrap: true, render: (p) => <span className="small">{p.skills.join(", ") || "—"}</span> },
    { key: "zones", header: tr("pt.col.zones"), wrap: true, render: (p) => <span className="small">{p.zoneIds.map((z) => zone(z)).join(", ") || "—"}</span> },
    ...(tab === "queue"
      ? [
          { key: "quiz", header: tr("pt.col.quiz"), render: (p: PartnerListRow) => (p.quizScore == null ? "—" : <Badge tone={p.quizScore >= 4 ? "ok" : "warn"}>{`${p.quizScore}/5`}</Badge>) },
          { key: "applied", header: tr("pt.col.applied"), render: (p: PartnerListRow) => fmt.date(p.appliedAt) },
        ]
      : [
          { key: "online", header: tr("pt.col.online"), render: (p: PartnerListRow) => (p.online ? <Badge tone="ok" dot>{tr("pt.online")}</Badge> : <span className="muted small">{tr("pt.offline")}</span>) },
          { key: "rating", header: tr("pt.col.rating"), align: "right" as const, render: (p: PartnerListRow) => (p.rating == null ? "—" : <span className="row gap4" style={{ justifyContent: "flex-end" }}>{p.rating}<Icon name="star" size={13} /></span>) },
          { key: "jobs", header: tr("pt.col.jobs"), align: "right" as const, render: (p: PartnerListRow) => fmt.num(p.jobsDone) },
        ]),
    ...(tab === "expiring"
      ? [
          {
            key: "exp",
            header: tr("pt.col.expiring"),
            wrap: true,
            render: (p: PartnerListRow) => (
              <div className="stack gap4">
                {p.expiringDocuments.map((d, i) => (
                  <span key={i} className="small">
                    {docLabel(tr, d.type)} · {fmt.plainDate(d.expiresOn)}
                  </span>
                ))}
              </div>
            ),
          },
        ]
      : []),
  ];

  return (
    <div className="page">
      <PageHeader
        title={tr("pt.title")}
        subtitle={tr("pt.subtitle")}
        actions={
          <div className="row gap8">
          {canAdd && (
            <button className="btn primary small" onClick={() => setAdding(true)}>
              <Icon name="plus" size={16} />{tr("pt.add")}
            </button>
          )}
          <ViewToggle
            value={view}
            onChange={(v) =>
              setParams(
                (prev) => {
                  const n = new URLSearchParams(prev);
                  if (v === "cards") n.set("view", "cards");
                  else n.delete("view");
                  return n;
                },
                { replace: true },
              )
            }
          />
          </div>
        }
      />
      <div className="list-bar">
        <Tabs<Filter>
          variant="pills"
          label={tr("pt.title")}
          tabs={FILTERS.map((f) => ({ key: f, label: tr(`pt.tab.${f}`), count: counts[f] ?? null }))}
          value={tab}
          onChange={(k) => {
            const next = new URLSearchParams(params);
            next.set("tab", k);
            setParams(next, { replace: true });
          }}
        />
        <div className="toolbar">
          <SearchField value={search} onChange={setSearch} placeholder={tr("pt.searchPlaceholder")} label={tr("c.search")} />
          <FilterButton
            count={appliedCount}
            onClick={() => {
              setDraft(applied);
              setFilterOpen(true);
            }}
          />
        </div>
      </div>
      <ErrorText error={error} onRetry={() => void reload()} />
      {view === "list" ? (
        <div className="card flush">
          <Table columns={columns} rows={data} loading={loading} rowKey={(p) => p.id} onRowClick={(p) => navigate(go(p))} maxHeight="calc(100vh - 300px)" />
        </div>
      ) : loading && !data ? (
        <CardGridSkeleton />
      ) : data && data.length === 0 ? (
        <div className="card">
          <Empty title={tr("c.noResults")} hint={tr("c.noResultsHint")} />
        </div>
      ) : (
        <CardGrid>
          {data?.map((p) => (
            <div key={p.id} className="ecard clickable" role="link" tabIndex={0} onClick={() => navigate(go(p))} onKeyDown={(e) => e.key === "Enter" && navigate(go(p))}>
              <div className="ecard-top">
                <Avatar name={p.name} size={40} />
                <div className="grow">
                  <div className="ecard-title">{p.name ?? tr("pt.noName")}</div>
                  <div className="hint">{p.code}</div>
                </div>
                <PartnerStatusBadge status={p.status} application={p.applicationStatus} />
              </div>
              <div className="ecard-facts">
                <div>
                  <Icon name="phone" size={15} />
                  <span>{fmt.phone(p.phone)}</span>
                </div>
                <div>
                  <Icon name="map-pin" size={15} />
                  <span>{p.zoneIds.map((z) => zone(z)).join(", ") || "—"}</span>
                </div>
                <div>
                  <Icon name="clipboard" size={15} />
                  <span>{p.skills.join(", ") || "—"}</span>
                </div>
                {tab === "queue" ? (
                  <div>
                    <Icon name="clock" size={15} />
                    <span>{fmt.date(p.appliedAt)}</span>
                    {p.quizScore != null && <Badge tone={p.quizScore >= 4 ? "ok" : "warn"}>{`${p.quizScore}/5`}</Badge>}
                  </div>
                ) : (
                  <div>
                    <Icon name="star" size={15} />
                    <span>
                      {p.rating == null ? "—" : p.rating} · {tr("bk.jobsCount", { n: fmt.num(p.jobsDone) })}
                    </span>
                  </div>
                )}
              </div>
              <div className="ecard-foot">
                {p.online ? (
                  <Badge tone="ok" dot>
                    {tr("pt.online")}
                  </Badge>
                ) : (
                  <span className="muted small">{tr("pt.offline")}</span>
                )}
                <Badge tone="brand">{tierLabel(tr, p.tier)}</Badge>
              </div>
            </div>
          ))}
        </CardGrid>
      )}
      {adding && <AddPartnerDialog onClose={() => setAdding(false)} onAdded={(id) => navigate(`/partners/${id}`)} />}
      <AdvancedFilter
        open={filterOpen}
        onClose={() => setFilterOpen(false)}
        categories={categories}
        onClear={() => setDraft(empty)}
        onApply={() => {
          setApplied(draft);
          setFilterOpen(false);
        }}
      />
    </div>
  );
}
