import type { ReactNode } from "react";
import { Link } from "react-router";
import { STATUS_BADGE, type JobStatus } from "@petals/shared";
import { useLocale } from "../locale";
import { useFmt } from "../format";
import { useT } from "../strings";
import { Icon, type IconName } from "./Icon";
import { Skeleton } from "./Skeleton";

/** Page title row with optional subtitle, breadcrumb back-link and actions on the right. */
export function PageHeader({ title, subtitle, back, actions }: { title: ReactNode; subtitle?: ReactNode; back?: { to: string; label: string }; actions?: ReactNode }) {
  return (
    <header className="page-head">
      <div className="page-head-text">
        {back && (
          <Link to={back.to} className="crumb">
            <Icon name="chevron-left" size={14} /> {back.label}
          </Link>
        )}
        <h1 className="h1">{title}</h1>
        {subtitle && <div className="muted">{subtitle}</div>}
      </div>
      {actions && <div className="row wrap gap8">{actions}</div>}
    </header>
  );
}

export function Card({ title, actions, children, className, pad = true }: { title?: ReactNode; actions?: ReactNode; children?: ReactNode; className?: string; pad?: boolean }) {
  return (
    <section className={`card${pad ? "" : " flush"}${className ? ` ${className}` : ""}`}>
      {(title || actions) && (
        <div className="card-head">
          {title && <h2 className="h3">{title}</h2>}
          {actions && <div className="row wrap gap8">{actions}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

export type Tone = "neutral" | "ok" | "warn" | "bad" | "info" | "brand";

export function Badge({ tone = "neutral", children, dot }: { tone?: Tone; children: ReactNode; dot?: boolean }) {
  return (
    <span className={`badge ${tone}`}>
      {dot && <i aria-hidden />}
      {children}
    </span>
  );
}

/** Job status badge with the design colors and translated label. */
export function StatusBadge({ status }: { status: JobStatus }) {
  const { t } = useLocale();
  const c = STATUS_BADGE[status] ?? { bg: "#F4F6F5", fg: "#2B3836" };
  return (
    <span className="badge" style={{ background: c.bg, color: c.fg }}>
      <i aria-hidden style={{ background: c.fg }} />
      {t(`status.${status}`)}
    </span>
  );
}

/** Dollar amount from cents. `signed` shows a leading + for positive values. */
export function Money({ fils, signed, strong }: { fils: number | null | undefined; signed?: boolean; strong?: boolean }) {
  const fmt = useFmt();
  if (fils == null) return <span className="muted">—</span>;
  const text = fmt.money(Math.abs(fils));
  const sign = fils < 0 ? "−" : signed && fils > 0 ? "+" : "";
  const out = `${sign}${text}`;
  return <span className={`money${fils < 0 ? " neg" : ""}`}>{strong ? <b>{out}</b> : out}</span>;
}

export function Kpi({ label, value, hint, tone, icon, trend, to }: { to?: string; label: ReactNode; value: ReactNode; hint?: ReactNode; tone?: "up" | "down" | "warn" | "bad" | "muted"; icon?: IconName; trend?: "up" | "down" | "muted" }) {
  const card = (
    <div className="card kpi" style={to ? { height: "100%" } : undefined}>
      <div className="kpi-top">
        <small>{label}</small>
        {icon && (
          <span className={`kpi-ico ${tone ?? "muted"}`} aria-hidden>
            <Icon name={icon} size={18} />
          </span>
        )}
      </div>
      <b>{value}</b>
      {hint != null && (
        <span className={`kpi-hint ${tone ?? "muted"}`}>
          {trend && trend !== "muted" && <Icon name="arrow-right" size={13} strokeWidth={2.25} className={`trend-${trend}`} />}
          {hint}
        </span>
      )}
    </div>
  );
  // With a destination, the whole card is a link.
  return to ? <Link to={to} style={{ display: "block", color: "inherit", textDecoration: "none" }}>{card}</Link> : card;
}

export function Empty({ title, hint, children, icon = "search" }: { title?: ReactNode; hint?: ReactNode; children?: ReactNode; icon?: IconName }) {
  const tr = useT();
  return (
    <div className="empty">
      <div className="empty-dot" aria-hidden>
        <Icon name={icon} size={22} />
      </div>
      <div className="empty-title">{title ?? tr("c.noResults")}</div>
      {hint && <p className="muted small">{hint}</p>}
      {children}
    </div>
  );
}

export function Loading({ label }: { label?: string }) {
  const tr = useT();
  return (
    <div className="loading-block" role="status">
      <Skeleton w="38%" h={16} />
      <Skeleton h={12} />
      <Skeleton w="88%" h={12} />
      <Skeleton w="64%" h={12} />
      <span className="sr-only">{label ?? tr("c.loading")}</span>
    </div>
  );
}

export function ErrorText({ error, onRetry }: { error: string | null | undefined; onRetry?: () => void }) {
  const tr = useT();
  if (!error) return null;
  return (
    <div className="error row between" role="alert">
      <span>{error}</span>
      {onRetry && (
        <button className="btn ghost small" onClick={onRetry}>
          {tr("c.retry")}
        </button>
      )}
    </div>
  );
}

export function Notice({ tone = "info", children }: { tone?: Tone; children: ReactNode }) {
  return <div className={`notice ${tone}`}>{children}</div>;
}

export interface TabItem<K extends string> {
  key: K;
  label: ReactNode;
  count?: number | null;
}

export function Tabs<K extends string>({ tabs, value, onChange, variant = "line", label }: { tabs: TabItem<K>[]; value: K | null; onChange: (k: K) => void; variant?: "line" | "pills"; label?: string }) {
  const onKey = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    const btns = [...e.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]')];
    const i = btns.indexOf(document.activeElement as HTMLButtonElement);
    if (i < 0) return;
    e.preventDefault();
    btns[(i + (e.key === "ArrowRight" ? 1 : -1) + btns.length) % btns.length]?.focus();
  };
  return (
    <div className={`tabs${variant === "pills" ? " pills" : ""}`} role="tablist" aria-label={label} onKeyDown={onKey}>
      {tabs.map((tab) => (
        <button key={tab.key} type="button" role="tab" aria-selected={tab.key === value} tabIndex={tab.key === value || value == null ? 0 : -1} className={tab.key === value ? "on" : undefined} onClick={() => onChange(tab.key)}>
          {tab.label}
          {tab.count != null && <span className="tab-count">{tab.count}</span>}
        </button>
      ))}
    </div>
  );
}

/** Label/value list used in detail panels. */
export function KV({ items }: { items: [ReactNode, ReactNode][] }) {
  return (
    <dl className="kv">
      {items.map(([k, v], i) => (
        <div key={i} className="kv-row">
          <dt>{k}</dt>
          <dd>{v ?? "—"}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Initials avatar, tinted by name so the same person always gets the same colour. */
export function Avatar({ name, size = 36 }: { name: string | null | undefined; size?: number }) {
  const initials = (name ?? "?")
    .split(/\s+/)
    .filter(Boolean)
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
  let h = 0;
  for (const ch of name ?? "") h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return (
    <span className={`avatar av-${h % 6}`} style={{ width: size, height: size, fontSize: Math.max(10, Math.round(size / 2.8)) }} aria-hidden>
      {initials || "?"}
    </span>
  );
}

/** Horizontal bar used in simple CSS charts (service mix, reasons). */
export function Bar({ pct, tone = "brand" }: { pct: number; tone?: "brand" | "muted" | "warn" | "bad" }) {
  return (
    <span className={`bar ${tone}`}>
      <span style={{ width: `${Math.max(0, Math.min(100, pct))}%` }} />
    </span>
  );
}
