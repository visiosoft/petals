import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router";
import type { PartnerListRow } from "../../api/types";
import { Table, type Column } from "../../components/Table";
import { Avatar, Badge, Card, ErrorText, PageHeader, Tabs } from "../../components/ui";
import { TextInput } from "../../components/Field";
import { useNames } from "../../components/pickers";
import { useApi, qs } from "../../hooks";
import { useFmt } from "../../format";
import { useT } from "../../strings";
import { api } from "../../auth";
import { PartnerStatusBadge, docLabel, tierLabel } from "./shared";
import "../../styles/people.css";

type Filter = "all" | "queue" | "suspended" | "expiring";
const FILTERS: Filter[] = ["all", "queue", "suspended", "expiring"];

export function PartnersPage() {
  const tr = useT();
  const fmt = useFmt();
  const navigate = useNavigate();
  const { zone } = useNames();
  const [params, setParams] = useSearchParams();
  const tab = (FILTERS.includes(params.get("tab") as Filter) ? params.get("tab") : "all") as Filter;
  const [search, setSearch] = useState(params.get("q") ?? "");
  const [q, setQ] = useState(search);

  useEffect(() => {
    const id = window.setTimeout(() => setQ(search.trim()), 300);
    return () => window.clearTimeout(id);
  }, [search]);

  const { data, loading, error, reload } = useApi<PartnerListRow[]>(`/v1/admin/partners${qs({ filter: tab, q })}`);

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
        <div className="row gap8">
          <Avatar name={p.name} size={32} />
          <div>
            <div className="strong">{p.name ?? tr("pt.noName")}</div>
            <div className="hint">{p.code}</div>
          </div>
        </div>
      ),
    },
    { key: "phone", header: tr("c.phone"), render: (p) => p.phone ?? "—" },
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
          { key: "rating", header: tr("pt.col.rating"), align: "right" as const, render: (p: PartnerListRow) => (p.rating == null ? "—" : `${p.rating} ★`) },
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
      <PageHeader title={tr("pt.title")} subtitle={tr("pt.subtitle")} />
      <Tabs<Filter>
        tabs={FILTERS.map((f) => ({ key: f, label: tr(`pt.tab.${f}`), count: counts[f] ?? null }))}
        value={tab}
        onChange={(k) => {
          const next = new URLSearchParams(params);
          next.set("tab", k);
          setParams(next, { replace: true });
        }}
      />
      <Card pad={false}>
        <div className="toolbar people-toolbar">
          <TextInput className="search" type="search" placeholder={tr("pt.searchPlaceholder")} value={search} onChange={(e) => setSearch(e.target.value)} aria-label={tr("c.search")} />
        </div>
        <ErrorText error={error} onRetry={() => void reload()} />
        <Table
          columns={columns}
          rows={data}
          loading={loading}
          rowKey={(p) => p.id}
          onRowClick={(p) => navigate(p.applicationStatus === "submitted" && tab === "queue" ? `/partners/${p.id}/review` : `/partners/${p.id}`)}
          maxHeight="70vh"
        />
      </Card>
    </div>
  );
}

