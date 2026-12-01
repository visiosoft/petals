import type { ReactNode } from "react";
import { useT } from "../strings";
import { Icon } from "./Icon";

export type ViewMode = "list" | "cards";

/** List / Card switch shown in page headers. */
export function ViewToggle({ value, onChange }: { value: ViewMode; onChange: (v: ViewMode) => void }) {
  const tr = useT();
  return (
    <div className="view-toggle" role="group" aria-label={tr("ui.view")}>
      <button type="button" className={value === "list" ? "on" : undefined} aria-pressed={value === "list"} onClick={() => onChange("list")}>
        <Icon name="list" size={16} />
        {tr("ui.view.list")}
      </button>
      <button type="button" className={value === "cards" ? "on" : undefined} aria-pressed={value === "cards"} onClick={() => onChange("cards")}>
        <Icon name="grid" size={16} />
        {tr("ui.view.cards")}
      </button>
    </div>
  );
}

/** Inline search box with a magnifier. */
export function SearchField({ value, onChange, placeholder, label }: { value: string; onChange: (v: string) => void; placeholder: string; label: string }) {
  return (
    <div className="search-field">
      <Icon name="search" size={16} />
      <input type="search" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-label={label} />
    </div>
  );
}

/** "Filter" button with a count of active filters. */
export function FilterButton({ count, onClick }: { count: number; onClick: () => void }) {
  const tr = useT();
  return (
    <button type="button" className={`btn secondary filter-btn${count ? " active" : ""}`} onClick={onClick} aria-haspopup="dialog">
      <Icon name="sliders" size={16} />
      {tr("ui.filter")}
      {count > 0 && <span className="count-chip">{count}</span>}
    </button>
  );
}

/** Responsive grid of entity cards (card view). */
export function CardGrid({ children }: { children: ReactNode }) {
  return <div className="card-grid">{children}</div>;
}
