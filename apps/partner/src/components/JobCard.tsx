import { Pressable, View } from "react-native";
import { router } from "expo-router";
import { Icon, StatusBadge, T, useTheme, type IconName } from "@petals/mobile";
import { START_TRIP_WINDOW_MIN } from "@petals/shared";
import { useT } from "../lib/i18n";
import { minutesUntil } from "../lib/dates";
import type { JobListItem } from "../lib/types";
import { Card, IconBadge, PillButton } from "./ui";

export const ACTIVE_STATUSES = ["partner_assigned", "on_the_way", "arrived", "in_progress"] as const;

/** A line icon that fits the service name (falls back to sparkles). */
export function serviceIcon(name: string): IconName {
  const n = name.toLowerCase();
  if (/(ac |a\/c|air)/.test(n)) return "snow-outline";
  if (/(laundry|iron|ropa)/.test(n)) return "shirt-outline";
  if (/(window|ventana)/.test(n)) return "grid-outline";
  if (/(move|mudanza)/.test(n)) return "cube-outline";
  if (/(office|oficina|warehouse|commercial)/.test(n)) return "business-outline";
  if (/(sofa|carpet|alfombra)/.test(n)) return "bed-outline";
  if (/(deep|profunda)/.test(n)) return "sparkles-outline";
  return "home-outline";
}

/** A job in a list: time, status, service, area and payout. `cta` adds the main action. */
export function JobCard({ job, cta, compact }: { job: JobListItem; cta?: boolean; compact?: boolean }) {
  const tx = useT();
  const { t } = tx;
  const theme = useTheme();
  const mins = minutesUntil(job.startAt);
  const when =
    mins > 0 && mins < 180 ? t("job.inMinutes", { n: mins }) : mins > 0 ? tx.dt(job.startAt, { time: false }) : null;
  const open = () => router.push(`/job/${job.id}`);
  const mine = job.completedAt != null;
  const service = tx.service(job);
  const action =
    !cta || compact ? null : job.status === "partner_assigned" ? (
      mins > START_TRIP_WINDOW_MIN ? (
        <PillButton label={t("job.view")} tone="soft" icon="arrow-forward" onPress={open} />
      ) : (
        <PillButton label={t("job.startTrip")} icon="navigate" onPress={open} />
      )
    ) : (ACTIVE_STATUSES as readonly string[]).includes(job.status) ? (
      <PillButton label={t("job.continue")} icon="arrow-forward" onPress={open} />
    ) : null;
  const details = (
    <>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <IconBadge name={serviceIcon(service)} size={48} />
        <View style={{ flex: 1, gap: 2 }}>
          <T variant="h4" numberOfLines={2} style={{ fontWeight: "800" }}>
            {service}
            {job.propertyType ? ` · ${tx.property(job.propertyType, job.bedrooms)}` : ""}
          </T>
          <T variant="bodyS" muted>
            {tx.time(job.startAt)} – {tx.time(job.endAt)}
            {when ? ` · ${when}` : ""}
          </T>
        </View>
        <T variant="h4" style={{ color: theme.primary, fontWeight: "800" }}>{tx.money(job.payoutFils)}</T>
      </View>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
        <Icon name="location-outline" size={16} color={theme.textMuted} />
        <T variant="bodyS" muted style={{ flexShrink: 1 }}>
          {[job.area, tx.hours(job.durationMin), job.cleaners > 1 ? t("job.cleaners", { n: job.cleaners }) : null].filter(Boolean).join(" · ")}
        </T>
        <View style={{ flex: 1 }} />
        <StatusBadge status={job.status} />
      </View>
      {mine && job.status === "in_progress" ? <T variant="bodyS" style={{ color: theme.primary }}>{t("job.youFinished")}</T> : null}
    </>
  );
  // With its own button, only the details are tappable: a button can't sit inside a button.
  return action ? (
    <Card>
      <Pressable accessibilityRole="button" onPress={open} style={({ pressed }) => ({ gap: 10, opacity: pressed ? 0.85 : 1 })}>
        {details}
      </Pressable>
      {action}
    </Card>
  ) : (
    <Card onPress={open}>{details}</Card>
  );
}
