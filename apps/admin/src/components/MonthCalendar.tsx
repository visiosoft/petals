import { useMemo, useState, type ReactNode } from "react";

/**
 * Month calendar in the GoWash style: a grey month bar, a dark weekday row, and a grid of days. Only the days in
 * `days` can be picked. The `panel` (that day's times) opens as a full-width band under the week of the picked day.
 */
export function MonthCalendar({ days, value, onChange, panel, locale }: { days: string[]; value: string | null; onChange: (d: string) => void; panel?: ReactNode; locale: string }) {
  const months = useMemo(() => [...new Set(days.map((d) => d.slice(0, 7)))], [days]);
  const [mi, setMi] = useState(() => Math.max(0, months.indexOf((value ?? days[0] ?? "").slice(0, 7))));
  const key = months[Math.min(mi, months.length - 1)];
  if (!key) return null;
  const [y, m] = key.split("-").map(Number) as [number, number];
  const offset = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7; // Monday first
  const count = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const cells: (number | null)[] = [...Array<null>(offset).fill(null), ...Array.from({ length: count }, (_, k) => k + 1)];
  while (cells.length % 7) cells.push(null);
  const weeks = Array.from({ length: cells.length / 7 }, (_, w) => cells.slice(w * 7, w * 7 + 7));
  const title = new Intl.DateTimeFormat(locale, { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(y, m - 1, 1)));
  const dow = Array.from({ length: 7 }, (_, k) => new Intl.DateTimeFormat(locale, { weekday: "short", timeZone: "UTC" }).format(new Date(Date.UTC(2024, 0, 1 + k))));
  const open = new Set(days);
  const iso = (n: number) => `${key}-${String(n).padStart(2, "0")}`;
  const nav = (dir: -1 | 1, glyph: string) => {
    const to = mi + dir;
    const off = to < 0 || to >= months.length;
    return (
      <button type="button" className="cal-nav" disabled={off} onClick={() => setMi(to)} aria-label={dir < 0 ? "Previous month" : "Next month"}>
        {glyph}
      </button>
    );
  };
  return (
    <div className="cal">
      <div className="cal-bar">
        {nav(-1, "←")}
        <span>{title}</span>
        {nav(1, "→")}
      </div>
      <div className="cal-dow">
        {dow.map((d, k) => (
          <span key={k}>{d}</span>
        ))}
      </div>
      {weeks.map((week, w) => (
        <div key={w}>
          <div className="cal-week">
            {week.map((n, k) => {
              const d = n ? iso(n) : "";
              const can = !!n && open.has(d);
              const on = d === value;
              return n ? (
                <button key={k} type="button" disabled={!can} aria-pressed={on} className={`cal-day${on ? " on" : ""}${can ? "" : " off"}`} onClick={() => onChange(d)}>
                  {n}
                </button>
              ) : (
                <span key={k} className="cal-day blank" />
              );
            })}
          </div>
          {panel && value && week.some((n) => n && iso(n) === value) ? <div className="cal-panel">{panel}</div> : null}
        </div>
      ))}
    </div>
  );
}
