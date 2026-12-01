import type { ReactNode } from "react";
import { useT } from "../strings";
import { Empty } from "./ui";
import { Icon } from "./Icon";
import { TableSkeleton } from "./Skeleton";

export interface Column<T> {
  key: string;
  header: ReactNode;
  render: (row: T, index: number) => ReactNode;
  align?: "left" | "right" | "center";
  width?: number | string;
  /** Allow the cell to wrap (cells are nowrap by default). */
  wrap?: boolean;
}

/**
 * Data table with sticky header, loading and empty states.
 *   <Table columns={cols} rows={data?.rows} loading={loading} rowKey={(r) => r.id} onRowClick={...} />
 */
export function Table<T>({
  columns,
  rows,
  loading,
  rowKey,
  onRowClick,
  empty,
  selectedKey,
  maxHeight,
  footer,
  compact,
}: {
  columns: Column<T>[];
  rows: T[] | null | undefined;
  loading?: boolean;
  rowKey: (row: T, index: number) => string;
  onRowClick?: (row: T) => void;
  empty?: ReactNode;
  selectedKey?: string | null;
  maxHeight?: number | string;
  footer?: ReactNode;
  compact?: boolean;
}) {
  const tr = useT();
  const showLoading = loading && !rows;
  return (
    <div className="table-wrap" style={maxHeight ? { maxHeight } : undefined}>
      <table className={`table${compact ? " compact" : ""}`} aria-busy={showLoading || undefined}>
        <thead>
          <tr>
            {columns.map((c) => (
              <th key={c.key} style={{ textAlign: c.align ?? "left", width: c.width }}>
                {c.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {showLoading && <TableSkeleton cols={columns.length} />}
          {!showLoading && rows && rows.length === 0 && (
            <tr>
              <td colSpan={columns.length} className="wrap">
                {empty ?? <Empty title={tr("c.noResults")} />}
              </td>
            </tr>
          )}
          {!showLoading &&
            rows?.map((r, i) => {
              const k = rowKey(r, i);
              return (
                <tr
                  key={k}
                  className={`${onRowClick ? "clickable" : ""}${selectedKey === k ? " selected" : ""}`}
                  onClick={onRowClick ? () => onRowClick(r) : undefined}
                  tabIndex={onRowClick ? 0 : undefined}
                  onKeyDown={onRowClick ? (e) => e.key === "Enter" && onRowClick(r) : undefined}
                >
                  {columns.map((c) => (
                    <td key={c.key} style={{ textAlign: c.align ?? "left" }} className={c.wrap ? "wrap" : undefined}>
                      {c.render(r, i)}
                    </td>
                  ))}
                </tr>
              );
            })}
        </tbody>
        {footer && (
          <tfoot>
            <tr>
              <td colSpan={columns.length}>{footer}</td>
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  );
}

export function Pagination({ page, pageSize, total, onPage }: { page: number; pageSize: number; total: number; onPage: (p: number) => void }) {
  const tr = useT();
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const from = total ? (page - 1) * pageSize + 1 : 0;
  const to = Math.min(total, page * pageSize);
  return (
    <div className="pager">
      <span className="muted small">{tr("c.rowsOf", { from, to, total })}</span>
      <div className="row gap8">
        <button className="btn secondary small icon-only" disabled={page <= 1} onClick={() => onPage(page - 1)} aria-label={tr("c.previous")}>
          <Icon name="chevron-left" size={16} />
        </button>
        <span className="small">{tr("c.page", { page, pages })}</span>
        <button className="btn secondary small icon-only" disabled={page >= pages} onClick={() => onPage(page + 1)} aria-label={tr("c.next")}>
          <Icon name="chevron-right" size={16} />
        </button>
      </div>
    </div>
  );
}
