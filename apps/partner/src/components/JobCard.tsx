import { View } from "react-native";
import { router } from "expo-router";
import { Button, Card, StatusBadge, T, useTheme } from "@petals/mobile";
import { useT } from "../lib/i18n";
import { minutesUntil } from "../lib/dates";
import type { JobListItem } from "../lib/types";

export const ACTIVE_STATUSES = ["partner_assigned", "on_the_way", "arrived", "in_progress"] as const;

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
  return (
    <Card onPress={open}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <T variant="bodyS" style={{ fontWeight: "700", flex: 1 }}>
          {tx.time(job.startAt)} – {tx.time(job.endAt)}
          {when ? ` · ${when}` : ""}
        </T>
        <StatusBadge status={job.status} />
      </View>
      <T variant="h4">
        {tx.service(job)}
        {job.propertyType ? ` · ${tx.property(job.propertyType, job.bedrooms)}` : ""}
      </T>
      <T variant="bodyS" muted>
        {[job.area, tx.hours(job.durationMin), job.cleaners > 1 ? t("job.cleaners", { n: job.cleaners }) : null, t("job.payout", { amount: tx.money(job.payoutFils) })].filter(Boolean).join(" · ")}
      </T>
      {mine && job.status === "in_progress" ? <T variant="bodyS" style={{ color: theme.primary }}>{t("job.youFinished")}</T> : null}
      {cta && !compact ? (
        job.status === "partner_assigned" ? (
          <Button label={t("job.startTrip")} onPress={open} />
        ) : (ACTIVE_STATUSES as readonly string[]).includes(job.status) ? (
          <Button label={t("job.continue")} onPress={open} />
        ) : null
      ) : null}
    </Card>
  );
}
