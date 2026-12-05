import type { ReactNode } from "react";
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

/** Horizontal day strip ("Sat 7"). */
export function DateStrip({ days, value, onChange }: { days: string[]; value: string | null; onChange: (d: string) => void }) {
  const theme = useTheme();
  const { locale } = useT();
  const first = days[0] ? dayParts(days[0], locale) : null;
  const last = days.length ? dayParts(days[days.length - 1]!, locale) : null;
  return (
    <View style={{ gap: 10 }}>
      {first && last ? (
        <T style={{ fontWeight: "700", textTransform: "capitalize" }}>
          {first.month === last.month ? `${first.month} ${first.year}` : `${first.month} – ${last.month} ${last.year}`}
        </T>
      ) : null}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingBottom: 4 }}>
        {days.map((d) => {
          const p = dayParts(d, locale);
          const on = d === value;
          return (
            <Pressable
              key={d}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              accessibilityLabel={`${p.dow} ${p.num} ${p.month}`}
              onPress={() => onChange(d)}
              style={[styles.day, { backgroundColor: on ? theme.primary : theme.surface, borderColor: on ? theme.primary : theme.border }]}
            >
              <T variant="caption" style={{ color: on ? theme.onPrimary : theme.textMuted, textTransform: "capitalize" }}>{p.dow}</T>
              <T variant="h3" style={{ color: on ? theme.onPrimary : theme.text }}>{p.num}</T>
            </Pressable>
          );
        })}
      </ScrollView>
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
              <T variant="bodyM" style={{ fontWeight: "700", color: on ? theme.onPrimary : theme.text }}>{clockTime(s.time, locale)}</T>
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
  day: { width: 60, height: 76, borderRadius: round.tile, borderWidth: 1.5, alignItems: "center", justifyContent: "center", gap: 2 },
  slot: { minHeight: 52, borderRadius: round.input, borderWidth: 1.5, alignItems: "center", justifyContent: "center", paddingVertical: 6, paddingHorizontal: 4, gap: 3 },
  hint: { paddingHorizontal: 8, height: 18, borderRadius: 9, justifyContent: "center" },
  slots: { flexDirection: "row", flexWrap: "wrap", marginHorizontal: -4 },
  slotCell: { width: "33.33%", padding: 4 },
  dot: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, marginTop: 1, alignItems: "center", justifyContent: "center" },
  line: { width: 2, flex: 1, marginVertical: 2 },
});
