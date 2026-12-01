import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useT } from "../strings";
import { Icon, type IconName } from "./Icon";
import { Avatar } from "./ui";

const FOCUSABLE = 'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])';

/** Right-side panel. Closes on Escape or backdrop click; keeps Tab inside while open and restores focus on close. */
export function SlideOver({
  open,
  title,
  onClose,
  children,
  footer,
  width = 720,
}: {
  open: boolean;
  title: ReactNode;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  width?: number;
}) {
  const tr = useT();
  const ref = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    if (!open) return;
    const before = document.activeElement as HTMLElement | null;
    const panel = ref.current;
    panel?.querySelector<HTMLElement>(".so-cats button, .so-body input, .so-body button")?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        closeRef.current();
      } else if (e.key === "Tab" && panel) {
        const items = [...panel.querySelectorAll<HTMLElement>(FOCUSABLE)];
        if (!items.length) return;
        const first = items[0]!;
        const last = items[items.length - 1]!;
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      before?.focus?.();
    };
  }, [open]);
  if (!open) return null;
  return (
    <div className="so-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="so-panel" role="dialog" aria-modal="true" aria-label={typeof title === "string" ? title : undefined} style={{ maxWidth: width }} ref={ref}>
        <div className="so-head">
          <h2 className="h3">{title}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label={tr("c.close")}>
            <Icon name="x" />
          </button>
        </div>
        {children}
        {footer && <div className="so-foot">{footer}</div>}
      </div>
    </div>
  );
}

export interface FilterCategory {
  key: string;
  label: string;
  icon?: IconName;
  /** How many options are picked in this category (shown as a count chip). */
  count?: number;
  content: ReactNode;
}

/** "Advanced filter" slide-over: category list on the left, options on the right, Clear all / Close / Apply below. */
export function AdvancedFilter({
  open,
  onClose,
  onApply,
  onClear,
  categories,
}: {
  open: boolean;
  onClose: () => void;
  onApply: () => void;
  onClear: () => void;
  categories: FilterCategory[];
}) {
  const tr = useT();
  const [active, setActive] = useState(categories[0]?.key ?? "");
  const current = categories.find((c) => c.key === active) ?? categories[0];
  return (
    <SlideOver
      open={open}
      onClose={onClose}
      title={tr("ui.filter.title")}
      footer={
        <>
          <button type="button" className="btn ghost" onClick={onClear}>
            {tr("ui.filter.clearAll")}
          </button>
          <span className="grow" />
          <button type="button" className="btn secondary" onClick={onClose}>
            {tr("c.close")}
          </button>
          <button type="button" className="btn primary" onClick={onApply}>
            {tr("ui.filter.apply")}
          </button>
        </>
      }
    >
      <div className="so-split">
        <nav className="so-cats" aria-label={tr("ui.filter.title")}>
          {categories.map((c) => (
            <button key={c.key} type="button" className={c.key === current?.key ? "on" : undefined} aria-current={c.key === current?.key ? "true" : undefined} onClick={() => setActive(c.key)}>
              {c.icon && <Icon name={c.icon} size={16} />}
              <span className="grow">{c.label}</span>
              {c.count ? <span className="count-chip">{c.count}</span> : <Icon name="chevron-right" size={14} className="faint" />}
            </button>
          ))}
        </nav>
        <div className="so-body">
          {current && <h3 className="so-title">{current.label}</h3>}
          {current?.content}
        </div>
      </div>
    </SlideOver>
  );
}

export interface FilterOption {
  value: string;
  label: string;
  sub?: string;
  /** Show an initials avatar next to the label. */
  avatar?: boolean;
}

/** Searchable checkbox (or radio) list used inside the advanced filter. */
export function OptionList({
  name,
  options,
  value,
  onChange,
  multiple = true,
  anyLabel,
}: {
  name: string;
  options: FilterOption[];
  value: string[];
  onChange: (v: string[]) => void;
  multiple?: boolean;
  /** Radio mode: label of the "no filter" row. */
  anyLabel?: string;
}) {
  const tr = useT();
  const [q, setQ] = useState("");
  const shown = useMemo(() => options.filter((o) => `${o.label} ${o.sub ?? ""}`.toLowerCase().includes(q.trim().toLowerCase())), [options, q]);
  const toggle = (v: string) => onChange(multiple ? (value.includes(v) ? value.filter((x) => x !== v) : [...value, v]) : [v]);
  return (
    <div className="opt-wrap">
      {options.length > 6 && (
        <div className="search-field">
          <Icon name="search" size={16} />
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={tr("ui.filter.searchOptions")} aria-label={tr("ui.filter.searchOptions")} />
        </div>
      )}
      <div className="opt-list" role={multiple ? "group" : "radiogroup"}>
        {!multiple && anyLabel && (
          <label className="opt">
            <input type="radio" name={name} checked={value.length === 0} onChange={() => onChange([])} />
            <span className="opt-label">{anyLabel}</span>
          </label>
        )}
        {shown.map((o) => (
          <label key={o.value} className="opt">
            <input type={multiple ? "checkbox" : "radio"} name={name} checked={value.includes(o.value)} onChange={() => toggle(o.value)} />
            {o.avatar && <Avatar name={o.label} size={28} />}
            <span className="opt-label">
              {o.label}
              {o.sub && <span className="hint"> {o.sub}</span>}
            </span>
          </label>
        ))}
        {shown.length === 0 && <p className="muted small">{tr("ui.filter.noOptions")}</p>}
      </div>
    </div>
  );
}
