import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { JOB_STATUSES } from "@petals/shared";
import type { BookingList, BookingListRow } from "../../api/types";
import { Badge, ErrorText, Money, PageHeader, StatusBadge } from "../../components/ui";
import { Pagination, Table, type Column } from "../../components/Table";
import { Select, TextInput } from "../../components/Field";
import { ServiceSelect, ZoneSelect, useNames } from "../../components/pickers";
import { qs, useApi } from "../../hooks";
import { useFmt } from "../../format";
import { useLocale } from "../../locale";
import { useT } from "../../strings";
import { downloadFromApi } from "../money/download";

const PAGE_SIZES = [25, 50, 100];

/** Admin › Bookings: filterable table (status, zone, service, dates, search) with paging and CSV export. */
export function BookingsPage() {
  const tr = useT();
  const { t, err } = useLocale();
  const fmt = useFmt();
  const navigate = useNavigate();
  const { serviceEn } = useNames();
  const [params, setParams] = useSearchParams();
  const [exportError, setExportError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  const status = params.get("status") ?? "";
  const zone = params.get("zoneIds") ?? "";
  const service = params.get("serviceIds") ?? "";
  const from = params.get("from") ?? "";
  const to = params.get("to") ?? "";
  const q = params.get("q") ?? "";
  const customerId = params.get("customerId") ?? "";
  const partnerId = params.get("partnerId") ?? "";
  const businessId = params.get("businessId") ?? "";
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
      { key: "when", header: tr("bk.col.when"), render: (r) => fmt.dateTime(r.startAt) },
      {
        key: "customer",
        header: tr("c.customer"),
        render: (r) => (
          <div>
            <div>{r.customer ?? "—"}</div>
            {r.phone && <div className="hint">{r.phone}</div>}
          </div>
        ),
      },
      {
        key: "service",
        header: tr("c.service"),
        render: (r) => `${serviceEn(r.serviceEn)} · ${r.units ? tr("c.units", { n: r.units }) : tr("c.hours", { n: r.durationMin / 60 })}`,
      },
      { key: "area", header: tr("c.area"), render: (r) => r.area || "—" },
      {
        key: "partner",
        header: tr("c.partner"),
        render: (r) => (r.partners.length ? r.partners.length > 1 ? `${r.partners[0]} +${r.partners.length - 1}` : r.partners[0] : <Badge tone="warn">{tr("c.unassigned")}</Badge>),
      },
      { key: "status", header: tr("c.status"), render: (r) => <StatusBadge status={r.status} /> },
      {
        key: "payment",
        header: tr("bk.col.payment"),
        render: (r) => (
          <div className="row gap8">
            <span>{tr(`pay.${r.paymentMethod}`)}</span>
            {r.paymentStatus !== "paid" && <Badge tone={r.paymentStatus === "unpaid" ? "warn" : "info"}>{tr(`payStatus.${r.paymentStatus}`)}</Badge>}
          </div>
        ),
      },
      { key: "total", header: tr("c.total"), align: "right", render: (r) => <Money fils={r.totalFils} /> },
    ],
    [tr, fmt, serviceEn],
  );

  return (
    <div className="page">
      <PageHeader
        title={t("admin.nav.bookings")}
        subtitle={data ? tr("bk.matchCount", { n: fmt.num(data.total) }) : tr("c.loading")}
        actions={
          <>
            <button className="btn secondary" onClick={() => void exportCsv()} disabled={exporting}>
              {exporting ? tr("c.loading") : tr("c.export")}
            </button>
            <Link to="/bookings/new" className="btn primary">
              {tr("bk.phoneBooking")}
            </Link>
          </>
        }
      />

      <div className="card">
        <div className="toolbar">
          <TextInput className="search" type="search" placeholder={tr("bk.searchPlaceholder")} value={search} onChange={(e) => setSearch(e.target.value)} aria-label={tr("c.search")} />
          <Select
            value={status}
            onChange={(e) => update({ status: e.target.value })}
            placeholder={tr("bk.allStatuses")}
            aria-label={tr("c.status")}
            options={[
              { value: "confirmed,rescheduled", label: tr("bk.filter.unassigned") },
              { value: "partner_assigned,on_the_way,arrived,in_progress", label: tr("bk.filter.live") },
              ...JOB_STATUSES.map((s) => ({ value: s, label: t(`status.${s}`) })),
            ]}
          />
          <ZoneSelect value={zone} onChange={(v) => update({ zoneIds: v })} />
          <ServiceSelect value={service} onChange={(v) => update({ serviceIds: v })} />
          <label className="row gap8 small">
            {tr("c.from")}
            <input type="date" className="input" value={from} onChange={(e) => update({ from: e.target.value })} />
          </label>
          <label className="row gap8 small">
            {tr("c.to")}
            <input type="date" className="input" value={to} onChange={(e) => update({ to: e.target.value })} />
          </label>
          {hasFilters && (
            <button className="btn ghost small" onClick={() => setParams(new URLSearchParams(), { replace: true })}>
              {tr("bk.clearFilters")}
            </button>
          )}
        </div>
        {(customerId || partnerId || businessId) && (
          <div className="row wrap gap8">
            {customerId && <FilterTag label={tr("bk.filteredCustomer")} to={`/customers?id=${customerId}`} onClear={() => update({ customerId: "" })} />}
            {partnerId && <FilterTag label={tr("bk.filteredPartner")} to={`/partners/${partnerId}`} onClear={() => update({ partnerId: "" })} />}
            {businessId && <FilterTag label={tr("bk.filteredBusiness")} to={`/customers/business/${businessId}`} onClear={() => update({ businessId: "" })} />}
          </div>
        )}
        <ErrorText error={error} onRetry={() => void reload()} />
        <ErrorText error={exportError} />
        <Table
          columns={columns}
          rows={data?.rows}
          loading={loading}
          rowKey={(r) => r.id}
          onRowClick={(r) => navigate(`/bookings/${r.id}`)}
          maxHeight="calc(100vh - 320px)"
        />
        {data && (
          <div className="row wrap between gap12">
            <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onPage={(p) => update({ page: String(p) })} />
            <label className="row gap8 small">
              {tr("bk.rows")}
              <Select
                value={String(pageSize)}
                onChange={(e) => update({ pageSize: e.target.value })}
                options={PAGE_SIZES.map((n) => ({ value: String(n), label: String(n) }))}
                style={{ width: 90, height: 36 }}
              />
            </label>
          </div>
        )}
        <p className="hint">{tr("bk.exportHint")}</p>
      </div>
    </div>
  );
}

function FilterTag({ label, to, onClear }: { label: string; to: string; onClear: () => void }) {
  const tr = useT();
  return (
    <span className="badge brand">
      <Link to={to}>{label}</Link>
      <button className="link-btn" onClick={onClear} aria-label={tr("c.close")}>
        ×
      </button>
    </span>
  );
}

