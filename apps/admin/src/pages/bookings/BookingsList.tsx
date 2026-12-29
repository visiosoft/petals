import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { JOB_STATUSES } from "@petals/shared";
import type { BookingList, BookingListRow } from "../../api/types";
import { Avatar, Badge, Empty, ErrorText, Money, PageHeader, StatusBadge, Tabs } from "../../components/ui";
import { Pagination, Table, type Column } from "../../components/Table";
import { Select } from "../../components/Field";
import { Icon } from "../../components/Icon";
import { CardGrid, FilterButton, SearchField, ViewToggle, type ViewMode } from "../../components/ListKit";
import { CardGridSkeleton } from "../../components/Skeleton";
import { AdvancedFilter, OptionList, type FilterCategory } from "../../components/SlideOver";
import { useNames } from "../../components/pickers";
import { qs, useApi } from "../../hooks";
import { useFmt } from "../../format";
import { useLocale } from "../../locale";
import { useT } from "../../strings";
import { downloadFromApi } from "../money/download";

const PAGE_SIZES = [25, 50, 100];
const LIVE = "partner_assigned,on_the_way,arrived,in_progress";
const WAITING = "confirmed,rescheduled";
/** New requests to approve, plus approved ones with no cleaner yet. The dashboard links here. */
const NEEDS_ACTION = "requested,confirmed,rescheduled";

type TabKey = "all" | "action" | "waiting" | "live" | "completed" | "cancelled";
const TAB_STATUS: Record<TabKey, string> = { all: "", action: NEEDS_ACTION, waiting: WAITING, live: LIVE, completed: "completed,closed", cancelled: "cancelled" };

const csv = (v: string) => (v ? v.split(",").filter(Boolean) : []);

/** Admin › Bookings: status tabs, inline search, advanced filter, list/card views, paging and CSV export. */
export function BookingsPage() {
  const tr = useT();
  const { t, err } = useLocale();
  const fmt = useFmt();
  const navigate = useNavigate();
  const { serviceEn, zone: zoneName, service: serviceName, name, catalog } = useNames();
  const [params, setParams] = useSearchParams();
  const [exportError, setExportError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);

  const status = params.get("status") ?? "";
  const zone = params.get("zoneIds") ?? "";
  const service = params.get("serviceIds") ?? "";
  const from = params.get("from") ?? "";
  const to = params.get("to") ?? "";
  const q = params.get("q") ?? "";
  const customerId = params.get("customerId") ?? "";
  const partnerId = params.get("partnerId") ?? "";
  const businessId = params.get("businessId") ?? "";
  const view: ViewMode = params.get("view") === "cards" ? "cards" : "list";
  const page = Number(params.get("page") ?? 1) || 1;
  const pageSize = Number(params.get("pageSize") ?? 25) || 25;

  // Search box is debounced into the URL.
  const [search, setSearch] = useState(q);
  useEffect(() => setSearch(q), [q]);
  useEffect(() => {
    if (search === q) return;
    const id = window.setTimeout(() => update({ q: search }), 350);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  function update(patch: Record<string, string>) {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    if (!("page" in patch)) next.delete("page");
    setParams(next, { replace: true });
  }

  const filters = { status, zoneIds: zone, serviceIds: service, from, to, q, customerId, partnerId, businessId };
  const query = qs({ ...filters, page, pageSize });
  const { data, loading, error, reload } = useApi<BookingList>(`/v1/admin/bookings${query}`);
  const hasFilters = Object.values(filters).some(Boolean);

  const tabs: { key: TabKey; label: string }[] = [
    { key: "all", label: tr("c.all") },
    { key: "action", label: tr("bk.tab.needsAction") },
    { key: "waiting", label: tr("ui.tab.waiting") },
    { key: "live", label: tr("bk.filter.live") },
    { key: "completed", label: t("status.completed") },
    { key: "cancelled", label: t("status.cancelled") },
  ];
  const activeTab = (Object.keys(TAB_STATUS) as TabKey[]).find((k) => TAB_STATUS[k] === status) ?? null;

  const statusOptions = useMemo(
    () => [
      { value: NEEDS_ACTION, label: tr("bk.tab.needsAction") },
      { value: WAITING, label: tr("bk.filter.unassigned") },
      { value: LIVE, label: tr("bk.filter.live") },
      ...JOB_STATUSES.map((s) => ({ value: s, label: t(`status.${s}`) })),
    ],
    [tr, t],
  );
  const statusLabel = statusOptions.find((o) => o.value === status)?.label ?? status;

  // Filters that are not covered by the tabs (these are what the Filter button counts).
  const extra = [activeTab == null && status, zone, service, from || to].filter(Boolean).length;

  // Slide-over works on a draft; Apply writes it to the URL.
  const [draft, setDraft] = useState({ status, zone: csv(zone), service: csv(service), from, to });
  function openFilter() {
    setDraft({ status, zone: csv(zone), service: csv(service), from, to });
    setFilterOpen(true);
  }
  function applyFilter() {
    update({ status: draft.status, zoneIds: draft.zone.join(","), serviceIds: draft.service.join(","), from: draft.from, to: draft.to });
    setFilterOpen(false);
  }
  function clearFilter() {
    setDraft({ status: "", zone: [], service: [], from: "", to: "" });
  }

  const categories: FilterCategory[] = [
    {
      key: "status",
      label: tr("ui.filter.cat.status"),
      icon: "clipboard",
      count: draft.status ? 1 : 0,
      content: <OptionList name="status" multiple={false} anyLabel={tr("c.all")} options={statusOptions} value={draft.status ? [draft.status] : []} onChange={(v) => setDraft({ ...draft, status: v[0] ?? "" })} />,
    },
    {
      key: "zone",
      label: tr("ui.filter.cat.zone"),
      icon: "map-pin",
      count: draft.zone.length,
      content: <OptionList name="zone" options={(catalog?.zones ?? []).map((z) => ({ value: z.id, label: name(z) }))} value={draft.zone} onChange={(v) => setDraft({ ...draft, zone: v })} />,
    },
    {
      key: "service",
      label: tr("ui.filter.cat.service"),
      icon: "tag",
      count: draft.service.length,
      content: <OptionList name="service" options={(catalog?.services ?? []).map((s) => ({ value: s.id, label: name(s) }))} value={draft.service} onChange={(v) => setDraft({ ...draft, service: v })} />,
    },
    {
      key: "dates",
      label: tr("ui.filter.cat.dates"),
      icon: "calendar",
      count: (draft.from ? 1 : 0) + (draft.to ? 1 : 0),
      content: (
        <div className="stack gap12">
          <label className="field">
            <span className="label">{tr("c.from")}</span>
            <input type="date" className="input" value={draft.from} onChange={(e) => setDraft({ ...draft, from: e.target.value })} />
          </label>
          <label className="field">
            <span className="label">{tr("c.to")}</span>
            <input type="date" className="input" value={draft.to} onChange={(e) => setDraft({ ...draft, to: e.target.value })} />
          </label>
        </div>
      ),
    },
  ];

  async function exportCsv() {
    setExporting(true);
    setExportError(null);
    try {
      await downloadFromApi(`/v1/admin/bookings/export.csv${qs(filters)}`, "bookings.csv");
    } catch (e) {
      setExportError(err(e));
    } finally {
      setExporting(false);
    }
  }

  const columns = useMemo<Column<BookingListRow>[]>(
    () => [
      { key: "ref", header: tr("bk.col.booking"), render: (r) => <Link to={`/bookings/${r.id}`} className="strong" onClick={(e) => e.stopPropagation()}>#{r.ref}</Link> },
      {
        key: "when",
        header: tr("bk.col.when"),
        render: (r) => {
          // Date over time keeps the whole table visible on a laptop screen.
          const [day, time] = fmt.dateTime(r.startAt).split(" · ");
          return (
            <div>
              <div>{day}</div>
              <div className="hint">{time}</div>
            </div>
          );
        },
      },
      {
        key: "customer",
        header: tr("c.customer"),
        render: (r) => (
          <div className="cell-person">
            <Avatar name={r.customer} size={32} />
            <div>
              <div className="strong">{r.customer ?? "—"}</div>
              {r.phone && <div className="hint">{fmt.phone(r.phone)}</div>}
            </div>
          </div>
        ),
      },
      {
        key: "service",
        header: tr("c.service"),
        render: (r) => (
          <div>
            <div>{`${serviceEn(r.serviceEn)} · ${r.units ? tr("c.units", { n: r.units }) : tr("c.hours", { n: r.durationMin / 60 })}`}</div>
            <div className="hint">{r.area || "—"}</div>
          </div>
        ),
      },
      {
        key: "partner",
        header: tr("c.partner"),
        render: (r) => (r.partners.length ? r.partners.length > 1 ? `${r.partners[0]} +${r.partners.length - 1}` : r.partners[0] : <Badge tone="warn">{tr("c.unassigned")}</Badge>),
      },
      { key: "status", header: tr("c.status"), render: (r) => <StatusBadge status={r.status} /> },
      {
        key: "total",
        header: tr("c.total"),
        align: "right",
        render: (r) => (
          <div className="stack" style={{ alignItems: "flex-end", gap: 2 }}>
            <Money fils={r.totalFils} />
            <span className="hint">{tr(`pay.${r.paymentMethod}`)}</span>
            {r.paymentStatus !== "paid" && <Badge tone={r.paymentStatus === "unpaid" ? "warn" : "info"}>{tr(`payStatus.${r.paymentStatus}`)}</Badge>}
          </div>
        ),
      },
    ],
    [tr, fmt, serviceEn],
  );

  const chips: { key: string; label: string; clear: () => void }[] = [
    ...(activeTab == null && status ? [{ key: "status", label: statusLabel, clear: () => update({ status: "" }) }] : []),
    ...csv(zone).map((id) => ({ key: `z${id}`, label: zoneName(id), clear: () => update({ zoneIds: csv(zone).filter((x) => x !== id).join(",") }) })),
    ...csv(service).map((id) => ({ key: `s${id}`, label: serviceName(id), clear: () => update({ serviceIds: csv(service).filter((x) => x !== id).join(",") }) })),
    ...(from ? [{ key: "from", label: `${tr("c.from")} ${fmt.plainDate(from)}`, clear: () => update({ from: "" }) }] : []),
    ...(to ? [{ key: "to", label: `${tr("c.to")} ${fmt.plainDate(to)}`, clear: () => update({ to: "" }) }] : []),
  ];

  return (
    <div className="page">
      <PageHeader
        title={t("admin.nav.bookings")}
        subtitle={data ? tr("bk.matchCount", { n: fmt.num(data.total) }) : tr("c.loading")}
        actions={
          <>
            <ViewToggle value={view} onChange={(v) => update({ view: v === "cards" ? "cards" : "" })} />
            <button className="btn secondary" onClick={() => void exportCsv()} disabled={exporting}>
              <Icon name="download" size={16} />
              {exporting ? tr("c.loading") : tr("c.export")}
            </button>
            <Link to="/bookings/new" className="btn primary">
              <Icon name="plus" size={16} />
              {tr("bk.phoneBooking")}
            </Link>
          </>
        }
      />

      <div className="list-bar">
        <Tabs<TabKey> variant="pills" label={tr("c.status")} tabs={tabs.map((x) => ({ ...x, count: activeTab === x.key && data ? data.total : null }))} value={activeTab} onChange={(k) => update({ status: TAB_STATUS[k] })} />
        <div className="toolbar">
          <SearchField value={search} onChange={setSearch} placeholder={tr("bk.searchPlaceholder")} label={tr("c.search")} />
          <FilterButton count={extra} onClick={openFilter} />
        </div>
      </div>

      {(chips.length > 0 || customerId || partnerId || businessId) && (
        <div className="active-filters">
          {chips.map((c) => (
            <span key={c.key} className="fchip">
              {c.label}
              <button type="button" onClick={c.clear} aria-label={`${tr("c.close")}: ${c.label}`}>
                <Icon name="x" size={12} />
              </button>
            </span>
          ))}
          {customerId && <FilterTag label={tr("bk.filteredCustomer")} to={`/customers?id=${customerId}`} onClear={() => update({ customerId: "" })} />}
          {partnerId && <FilterTag label={tr("bk.filteredPartner")} to={`/partners/${partnerId}`} onClear={() => update({ partnerId: "" })} />}
          {businessId && <FilterTag label={tr("bk.filteredBusiness")} to={`/customers/business/${businessId}`} onClear={() => update({ businessId: "" })} />}
          {hasFilters && (
            <button className="btn ghost small" onClick={() => setParams(view === "cards" ? new URLSearchParams({ view: "cards" }) : new URLSearchParams(), { replace: true })}>
              {tr("bk.clearFilters")}
            </button>
          )}
        </div>
      )}

      <ErrorText error={error} onRetry={() => void reload()} />
      <ErrorText error={exportError} />

      {view === "list" ? (
        <div className="card flush tight">
          <Table columns={columns} rows={data?.rows} loading={loading} rowKey={(r) => r.id} onRowClick={(r) => navigate(`/bookings/${r.id}`)} maxHeight="calc(100vh - 300px)" />
        </div>
      ) : loading && !data ? (
        <CardGridSkeleton />
      ) : data && data.rows.length === 0 ? (
        <div className="card"><Empty title={tr("c.noResults")} hint={tr("c.noResultsHint")} /></div>
      ) : (
        <CardGrid>
          {data?.rows.map((r) => (
            <BookingCard key={r.id} r={r} />
          ))}
        </CardGrid>
      )}

      {data && (
        <div className="row wrap between gap12">
          <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onPage={(p) => update({ page: String(p) })} />
          <label className="row gap8 small">
            {tr("bk.rows")}
            <Select value={String(pageSize)} onChange={(e) => update({ pageSize: e.target.value })} options={PAGE_SIZES.map((n) => ({ value: String(n), label: String(n) }))} style={{ width: 90, height: 34 }} />
          </label>
        </div>
      )}
      <p className="hint">{tr("bk.exportHint")}</p>

      <AdvancedFilter open={filterOpen} onClose={() => setFilterOpen(false)} onApply={applyFilter} onClear={clearFilter} categories={categories} />
    </div>
  );
}

function BookingCard({ r }: { r: BookingListRow }) {
  const tr = useT();
  const fmt = useFmt();
  const { serviceEn } = useNames();
  return (
    <Link to={`/bookings/${r.id}`} className="ecard">
      <div className="ecard-top">
        <Avatar name={r.customer} size={40} />
        <div className="grow">
          <div className="ecard-title">{r.customer ?? "—"}</div>
          <div className="hint">#{r.ref}</div>
        </div>
        <StatusBadge status={r.status} />
      </div>
      <div className="ecard-facts">
        <div>
          <Icon name="calendar" size={15} />
          <span>{fmt.dateTime(r.startAt)}</span>
        </div>
        <div>
          <Icon name="clipboard" size={15} />
          <span>{`${serviceEn(r.serviceEn)} · ${r.units ? tr("c.units", { n: r.units }) : tr("c.hours", { n: r.durationMin / 60 })}`}</span>
        </div>
        <div>
          <Icon name="map-pin" size={15} />
          <span>{r.area || "—"}</span>
        </div>
        <div>
          <Icon name="users" size={15} />
          {r.partners.length ? <span>{r.partners.length > 1 ? `${r.partners[0]} +${r.partners.length - 1}` : r.partners[0]}</span> : <Badge tone="warn">{tr("c.unassigned")}</Badge>}
        </div>
      </div>
      <div className="ecard-foot">
        <div className="row gap8">
          <span className="small">{tr(`pay.${r.paymentMethod}`)}</span>
          {r.paymentStatus !== "paid" && <Badge tone={r.paymentStatus === "unpaid" ? "warn" : "info"}>{tr(`payStatus.${r.paymentStatus}`)}</Badge>}
        </div>
        <span className="ecard-amount">
          <Money fils={r.totalFils} />
        </span>
      </div>
    </Link>
  );
}

function FilterTag({ label, to, onClear }: { label: string; to: string; onClear: () => void }) {
  const tr = useT();
  return (
    <span className="fchip">
      <Link to={to}>{label}</Link>
      <button type="button" onClick={onClear} aria-label={`${tr("c.close")}: ${label}`}>
        <Icon name="x" size={12} />
      </button>
    </span>
  );
}
