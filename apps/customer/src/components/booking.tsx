import { useMemo, useState, type ReactNode } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { Divider, Icon, PriceLine, ProviderRow, StatusBadge, T, round, useTheme } from "@petals/mobile";
import { STATUS_BADGE } from "@petals/shared";
import { clockTime, dayParts, hoursLabel } from "../lib/dates";
import { useT } from "../lib/i18n";
import { lineLabel } from "../lib/price";
import type { BookingDetail, BookingRow, JobStatus, QuoteLine, Slot } from "../lib/types";
import { serviceIcon } from "../lib/serviceIcon";
import { Card, Inline, ServiceThumb, colors } from "./ui";

/** List card for "My bookings": service icon, title, status, date and price. */
export function BookingCard({ b, onPress }: { b: BookingRow; onPress: () => void }) {
  const tr = useT();
  const theme = useTheme();
  const { t } = tr;
  const what = b.units ? t("booking.units", { n: b.units }) : t("booking.hours", { n: hoursLabel(b.durationMin) });
  const where = [b.address?.line1, b.partners.join(" & ") || null].filter(Boolean).join(" · ");
  return (
    <Card onPress={onPress} style={{ gap: 12 }}>
      <Inline gap={12} style={{ alignItems: "flex-start" }}>
        <ServiceThumb slug={b.serviceEn} icon={serviceIcon(b.serviceEn)} size={56} />
        <View style={{ flex: 1, gap: 4 }}>
          <T variant="h4" numberOfLines={2}>
            {tr.pick(b.serviceEn, b.serviceEs)}
            {b.subscriptionId ? " · " + t("booking.recurring") : ""}
          </T>
          <Inline gap={6}>
            <Icon name="calendar-outline" size={14} color={theme.textMuted} />
            <T variant="bodyS" muted style={{ flex: 1 }}>{tr.date(b.startAt)} · {what}</T>
          </Inline>
          {where ? <T variant="bodyS" muted numberOfLines={2}>{where}</T> : null}
        </View>
      </Inline>
      <View style={{ height: 1, backgroundColor: theme.raised }} />
      <Inline style={{ justifyContent: "space-between" }}>
        <StatusBadge status={b.status} />
        <T variant="h4" style={{ color: theme.primary }}>{tr.money(b.totalFils)}</T>
      </Inline>
      {b.status === "requested" && b.paymentStatus === "unpaid" ? <T variant="bodyS" style={{ color: colors.warning, fontWeight: "700" }}>{t("booking.awaitingPayment")}</T> : null}
    </Card>
  );
}

/**
 * Month calendar (GoWash style): grey month bar, dark weekday row, a grid of days.
 * Only the days in `days` (the ones the server offers) can be picked; the rest are greyed out.
 */
export function DateStrip({ days, value, onChange }: { days: string[]; value: string | null; onChange: (d: string) => void }) {
  const theme = useTheme();
  const { locale } = useT();
  const months = useMemo(() => [...new Set(days.map((d) => d.slice(0, 7)))], [days]);
  const startMonth = Math.max(0, months.indexOf((value ?? days[0] ?? "").slice(0, 7)));
  const [mi, setMi] = useState(startMonth);
  const key = months[Math.min(mi, months.length - 1)];
  if (!key) return null;
  const [y, m] = key.split("-").map(Number) as [number, number];
  const offset = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7; // Monday first
  const count = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const cells: (number | null)[] = [...Array(offset).fill(null), ...Array.from({ length: count }, (_, k) => k + 1)];
  while (cells.length % 7) cells.push(null);
  const title = new Intl.DateTimeFormat(locale, { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(y, m - 1, 1)));
  const dow = Array.from({ length: 7 }, (_, k) => new Intl.DateTimeFormat(locale, { weekday: "short", timeZone: "UTC" }).format(new Date(Date.UTC(2024, 0, 1 + k))));
  const open = new Set(days);
  const arrow = (dir: -1 | 1, name: "chevron-back" | "chevron-forward") => {
    const to = mi + dir;
    const off = to < 0 || to >= months.length;
    return (
      <Pressable accessibilityRole="button" accessibilityLabel={name} disabled={off} onPress={() => setMi(to)} hitSlop={10} style={{ opacity: off ? 0.3 : 1, padding: 4 }}>
        <Icon name={name} size={20} color="#FFFFFF" />
      </Pressable>
    );
  };
  return (
    <View style={[styles.cal, { borderColor: theme.border }]}>
      <View style={styles.calBar}>
        {arrow(-1, "chevron-back")}
        <T style={{ color: "#FFFFFF", fontWeight: "700", textTransform: "uppercase", letterSpacing: 1, fontSize: 13 }}>{title}</T>
        {arrow(1, "chevron-forward")}
      </View>
      <View style={styles.calDow}>
        {dow.map((d, k) => (
          <T key={k} style={{ flex: 1, textAlign: "center", color: "#FFFFFF", fontWeight: "700", textTransform: "uppercase", fontSize: 11, letterSpacing: 0.6 }}>{d}</T>
        ))}
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap", backgroundColor: theme.surface }}>
        {cells.map((n, k) => {
          const iso = n ? `${key}-${String(n).padStart(2, "0")}` : "";
          const can = !!n && open.has(iso);
          const on = iso === value;
          return (
            <View key={k} style={styles.calCell}>
              {n ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ selected: on, disabled: !can }}
                  accessibilityLabel={can ? iso : undefined}
                  disabled={!can}
                  onPress={() => onChange(iso)}
                  style={[styles.calDay, { backgroundColor: on ? theme.primary : can ? theme.surface : theme.raised }]}
                >
                  <T style={{ fontSize: 16, fontWeight: on ? "700" : "400", color: on ? "#FFFFFF" : can ? theme.text : "#C3CAD0" }}>{n}</T>
                </Pressable>
              ) : null}
            </View>
          );
        })}
      </View>
    </View>
  );
}

/**
 * Start-time grid with price badges (green costs less, amber costs more) and unavailable slots disabled.
 * With `cleaningFils` (the cleaning price incl. any tax) a badge shows the amount instead of the percentage.
 * `prices={false}` hides the badges where the time doesn't change the price.
 */
export function SlotGrid({ slots, value, onChange, cleaningFils, prices = true }: { slots: Slot[]; value: string | null; onChange: (s: Slot) => void; cleaningFils?: number | null; prices?: boolean }) {
  const { t, money, locale } = useT();
  const theme = useTheme();
  return (
    <View style={styles.slots}>
      {slots.filter((s) => !s.tooSoon).map((s) => {
        const on = value === s.startAt;
        const rule = s.available && prices ? s.hint : null;
        const saves = !!rule && !rule.startsWith("+");
        const pct = rule ? Number(rule.replace(/[^0-9.]/g, "")) / 100 : 0;
        const hint = !s.available ? t("slot.full") : rule && cleaningFils ? `${saves ? "−" : "+"}${money(Math.round(cleaningFils * pct))}` : rule;
        const tone = !rule ? [theme.raised, theme.textMuted] : saves ? [colors.successBg, "#166534"] : [colors.warningBg, "#92400E"];
        return (
          <View key={s.startAt} style={styles.slotCell}>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ selected: on, disabled: !s.available }}
              disabled={!s.available}
              onPress={() => onChange(s)}
              style={[styles.slot, { backgroundColor: on ? theme.primary : theme.surface, borderColor: on ? theme.primary : theme.border, opacity: s.available ? 1 : 0.45 }]}
            >
              <T variant="bodyM" style={{ fontWeight: "700", letterSpacing: 0.8, color: on ? theme.onPrimary : theme.text }}>{clockTime(s.time, locale)}</T>
              {hint ? (
                <View style={[styles.hint, { backgroundColor: on ? "rgba(255,255,255,0.22)" : tone[0] }]}>
                  <T variant="caption" numberOfLines={1} style={{ color: on ? theme.onPrimary : tone[1], fontWeight: "700" }}>{hint}</T>
                </View>
              ) : null}
            </Pressable>
          </View>
        );
      })}
    </View>
  );
}

/** Price breakdown from server lines. */
export function PriceLines({ lines, subtotalFils, vatFils, totalFils, addons }: { lines: QuoteLine[]; subtotalFils: number; vatFils: number; totalFils: number; addons?: { nameEn: string; nameEs: string }[] }) {
  const tr = useT();
  return (
    <View style={{ gap: 2 }}>
      {lines.map((l, i) => (
        <PriceLine key={`${l.label}-${i}`} label={lineLabel(l, tr, addons)} fils={l.amountFils} tone={l.kind === "discount" ? "discount" : undefined} />
      ))}
      <Divider />
      <PriceLine label={tr.t("price.subtotal")} fils={subtotalFils} />
      {vatFils ? <PriceLine label={tr.t("price.vat")} fils={vatFils} /> : null}
      <Divider />
      <PriceLine label={tr.t("price.total")} fils={totalFils} strong />
    </View>
  );
}

/** Vertical status timeline. Steps not reached yet are grey. */
export function Timeline({ items }: { items: { title: string; at?: string | null; done: boolean; current?: boolean }[] }) {
  const theme = useTheme();
  return (
    <Card style={{ paddingBottom: 4 }}>
      {items.map((it, i) => (
        <View key={`${it.title}-${i}`} style={{ flexDirection: "row", gap: 12 }}>
          <View style={{ alignItems: "center", width: 24 }}>
            <View style={[styles.dot, { backgroundColor: it.done ? theme.primary : theme.surface, borderColor: it.done || it.current ? theme.primary : theme.border }]}>
              {it.done ? <Icon name="checkmark" size={13} color={theme.onPrimary} /> : null}
            </View>
            {i < items.length - 1 ? <View style={[styles.line, { backgroundColor: it.done ? theme.primary : theme.raised }]} /> : null}
          </View>
          <View style={{ flex: 1, paddingBottom: 16, gap: 2 }}>
            <T style={{ fontWeight: it.current ? "800" : "600", color: it.done || it.current ? theme.text : theme.textMuted }}>{it.title}</T>
            {it.at ? <T variant="bodyS" muted>{it.at}</T> : null}
          </View>
        </View>
      ))}
    </Card>
  );
}

const ORDER: JobStatus[] = ["requested", "confirmed", "partner_assigned", "on_the_way", "arrived", "in_progress", "completed", "closed"];

/** The design's status timeline: every step of the happy path, with the time each was reached. */
export function useStatusTimeline(b: BookingDetail) {
  const tr = useT();
  const reached = new Map<JobStatus, string>();
  for (const e of b.timeline) {
    if (e.to && !reached.has(e.to)) reached.set(e.to, e.at);
    if (e.type === "created" && !reached.has("requested")) reached.set("requested", e.at);
  }
  if (!reached.has("requested")) reached.set("requested", b.timeline[0]?.at ?? b.startAt);
  const off = ["cancelled", "disputed", "rescheduled"].includes(b.status);
  const currentIdx = ORDER.indexOf(b.status);
  const items = ORDER.map((s, i) => {
    const at = reached.get(s);
    return {
      title: s === "confirmed" && b.paidFils > 0 && b.paymentStatus !== "unpaid" ? tr.t("timeline.confirmedPaid", { amount: tr.money(Math.min(b.paidFils, b.totalFils)) }) : tr.t(`status.${s}` as "status.confirmed"),
      at: at ? tr.date(at) : null,
      done: off ? !!at : currentIdx >= i,
      current: currentIdx === i,
    };
  });
  if (off) {
    const at = [...b.timeline].reverse().find((e) => e.to === b.status)?.at;
    const lastDone = items.filter((i) => i.done).length;
    items.splice(lastDone, 0, { title: tr.t(`status.${b.status}` as "status.confirmed"), at: at ? tr.date(at) : null, done: true, current: true });
    if (b.status === "cancelled") return items.slice(0, lastDone + 1);
  }
  return items;
}

/** Cleaner card: avatar, name, rating, jobs, and a round chat button when `onChat` is given. */
export function PartnerCard({ name, rating, jobs, note, right, onChat }: { name: string; rating: number | null; jobs: number; note?: string; right?: ReactNode; onChat?: () => void }) {
  const { t } = useT();
  return (
    <Card>
      <ProviderRow name={name} role={t("partner.verified")} rating={rating} jobs={jobs} onChat={onChat} />
      {note ? <T variant="bodyS" style={{ color: colors.primary800, fontWeight: "600" }}>{note}</T> : null}
      {right}
    </Card>
  );
}

/** Small status dot + label for subscription / issue states (non-job statuses). */
export function StatusDot({ status }: { status: JobStatus }) {
  const c = STATUS_BADGE[status];
  return <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: c.fg }} />;
}

const styles = StyleSheet.create({
  cal: { borderWidth: 1, borderRadius: 4, overflow: "hidden" },
  calBar: { backgroundColor: "#9A9C9E", paddingVertical: 10, paddingHorizontal: 12, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  calDow: { backgroundColor: "#3E3E3E", flexDirection: "row", paddingVertical: 9 },
  calCell: { width: "14.2857%", height: 48, borderWidth: StyleSheet.hairlineWidth, borderColor: "#ECEFF1" },
  calDay: { flex: 1, alignItems: "center", justifyContent: "center" },
  slot: { minHeight: 52, borderRadius: 999, borderWidth: 1.5, alignItems: "center", justifyContent: "center", paddingVertical: 6, paddingHorizontal: 4, gap: 3 },
  hint: { paddingHorizontal: 8, height: 18, borderRadius: 9, justifyContent: "center" },
  slots: { flexDirection: "row", flexWrap: "wrap", marginHorizontal: -4 },
  slotCell: { width: "33.33%", padding: 4 },
  dot: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, marginTop: 1, alignItems: "center", justifyContent: "center" },
  line: { width: 2, flex: 1, marginVertical: 2 },
});
