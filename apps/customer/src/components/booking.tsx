import type { ReactNode } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { Card, Chip, Divider, PriceLine, StatusBadge, T, useTheme } from "@petals/mobile";
import { STATUS_BADGE } from "@petals/shared";
import { dayParts, hoursLabel } from "../lib/dates";
import { useT } from "../lib/i18n";
import { lineLabel } from "../lib/price";
import type { BookingDetail, BookingRow, JobStatus, QuoteLine, Slot } from "../lib/types";
import { Avatar, Inline, colors } from "./ui";

/** List card for "My bookings". */
export function BookingCard({ b, onPress }: { b: BookingRow; onPress: () => void }) {
  const tr = useT();
  const { t } = tr;
  const what = b.units ? t("booking.units", { n: b.units }) : t("booking.hours", { n: hoursLabel(b.durationMin) });
  const where = [b.address?.line1, b.partners.join(" & ") || null].filter(Boolean).join(" · ");
  return (
    <Card onPress={onPress}>
      <Inline style={{ justifyContent: "space-between" }}>
        <T variant="bodyS" style={{ fontWeight: "700" }}>{tr.date(b.startAt)}</T>
        <StatusBadge status={b.status} />
      </Inline>
      <T variant="h4">
        {tr.pick(b.serviceEn, b.serviceEs)} · {what}
        {b.subscriptionId ? ` · ${t("booking.recurring")}` : ""}
      </T>
      {where ? <T variant="bodyS" muted numberOfLines={2}>{where}</T> : null}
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
              style={[styles.day, { backgroundColor: on ? theme.primary : theme.surface, borderColor: on ? theme.primary : theme.raised }]}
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

/** Start-time grid with hints (−10%) and unavailable slots disabled. */
export function SlotGrid({ slots, value, onChange }: { slots: Slot[]; value: string | null; onChange: (s: Slot) => void }) {
  const { t } = useT();
  return (
    <View style={styles.slots}>
      {slots.map((s) => (
        <View key={s.startAt} style={styles.slotCell}>
          <Chip
            label={s.time}
            hint={!s.available ? t("slot.full") : s.hint}
            selected={value === s.startAt}
            disabled={!s.available}
            onPress={() => onChange(s)}
          />
        </View>
      ))}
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
      <PriceLine label={tr.t("price.vat")} fils={vatFils} />
      <Divider />
      <PriceLine label={tr.t("price.total")} fils={totalFils} strong />
    </View>
  );
}

/** Vertical status timeline. Steps not reached yet are grey. */
export function Timeline({ items }: { items: { title: string; at?: string | null; done: boolean; current?: boolean }[] }) {
  const theme = useTheme();
  return (
    <View>
      {items.map((it, i) => (
        <View key={`${it.title}-${i}`} style={{ flexDirection: "row", gap: 12 }}>
          <View style={{ alignItems: "center", width: 16 }}>
            <View style={[styles.dot, { backgroundColor: it.done ? theme.primary : theme.surface, borderColor: it.done || it.current ? theme.primary : theme.border }]} />
            {i < items.length - 1 ? <View style={[styles.line, { backgroundColor: it.done ? theme.primary : theme.border }]} /> : null}
          </View>
          <View style={{ flex: 1, paddingBottom: 16, gap: 2 }}>
            <T style={{ fontWeight: it.current ? "700" : "600", color: it.done || it.current ? theme.text : theme.textMuted }}>{it.title}</T>
            {it.at ? <T variant="bodyS" muted>{it.at}</T> : null}
          </View>
        </View>
      ))}
    </View>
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
      title: s === "confirmed" && b.paidFils > 0 ? tr.t("timeline.confirmedPaid", { amount: tr.money(b.paidFils) }) : tr.t(`status.${s}` as "status.confirmed"),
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

/** Cleaner card: avatar, name, rating, jobs. */
export function PartnerCard({ name, rating, jobs, note, right }: { name: string; rating: number | null; jobs: number; note?: string; right?: ReactNode }) {
  const { t } = useT();
  return (
    <Card>
      <Inline>
        <Avatar name={name} />
        <View style={{ flex: 1, gap: 2 }}>
          <T variant="h4">{name}</T>
          <T variant="bodyS" muted>
            {[rating != null ? `${rating.toFixed(1)} ★` : null, t("partner.jobs", { n: jobs }), t("partner.verified")].filter(Boolean).join(" · ")}
          </T>
          {note ? <T variant="bodyS" style={{ color: colors.primary800, fontWeight: "600" }}>{note}</T> : null}
        </View>
        {right}
      </Inline>
    </Card>
  );
}

/** Small status dot + label for subscription / issue states (non-job statuses). */
export function StatusDot({ status }: { status: JobStatus }) {
  const c = STATUS_BADGE[status];
  return <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: c.fg }} />;
}

const styles = StyleSheet.create({
  day: { width: 56, height: 68, borderRadius: 16, borderWidth: 1.5, alignItems: "center", justifyContent: "center", gap: 2 },
  slots: { flexDirection: "row", flexWrap: "wrap", marginHorizontal: -4 },
  slotCell: { width: "33.33%", padding: 4 },
  dot: { width: 14, height: 14, borderRadius: 7, borderWidth: 2, marginTop: 4 },
  line: { width: 2, flex: 1, marginVertical: 2 },
});
