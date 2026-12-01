import { useEffect, useState } from "react";
import { Pressable, RefreshControl, ScrollView, View } from "react-native";
import { router } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { Card, Empty, Pill, Segmented, T, useTheme } from "@petals/mobile";
import { useT } from "../../lib/i18n";
import { usePartner } from "../../lib/partner";
import { useWork } from "../../lib/work";
import { useApi } from "../../hooks/useApi";
import { addDays, dateAtNoon, dubaiDate, weekday } from "../../lib/dates";
import type { JobListItem, TimeOff } from "../../lib/types";
import { Loader, OutlineButton, SosButton, Stat } from "../../components/common";
import { JobCard } from "../../components/JobCard";

export default function Schedule() {
  const tx = useT();
  const { t } = tx;
  const theme = useTheme();
  const { me } = usePartner();
  const work = useWork();
  const today = dubaiDate();
  const [view, setView] = useState<"day" | "week">("day");
  const [day, setDay] = useState(today);
  const [weekStart, setWeekStart] = useState(today);
  const from = view === "day" ? day : weekStart;
  const days = view === "day" ? 1 : 7;
  const jobs = useApi<JobListItem[]>(`/v1/partner/jobs?from=${from}&days=${days}`);
  const timeOff = useApi<TimeOff[]>("/v1/partner/time-off");

  useEffect(() => {
    void jobs.reload();
  }, [work.jobsVersion]); // eslint-disable-line react-hooks/exhaustive-deps

  const avail = me?.availability;
  const isOff = (d: string) =>
    (avail && !avail.days.includes(weekday(d))) || (timeOff.data ?? []).some((o) => o.fromDate <= d && o.toDate >= d);
  const list = (jobs.data ?? []).filter((j) => j.status !== "cancelled");
  const label = (d: string) => (d === today ? t("schedule.today", { date: tx.dt(dateAtNoon(d), { time: false }) }) : tx.dt(dateAtNoon(d), { time: false }));

  const arrows = (onPrev: () => void, onNext: () => void, title: string) => (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
      <Pressable accessibilityRole="button" accessibilityLabel={t("schedule.prev")} onPress={onPrev} style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}>
        <T variant="h3">‹</T>
      </Pressable>
      <T variant="h4" style={{ flex: 1, textAlign: "center" }}>{title}</T>
      <Pressable accessibilityRole="button" accessibilityLabel={t("schedule.next")} onPress={onNext} style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}>
        <T variant="h3">›</T>
      </Pressable>
    </View>
  );

  const totalMin = list.reduce((s, j) => s + j.durationMin, 0);
  const expected = list.reduce((s, j) => s + j.payoutFils, 0);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.bg }} edges={["top"]}>
      <ScrollView contentContainerStyle={{ padding: 20, gap: 14 }} refreshControl={<RefreshControl refreshing={false} onRefresh={() => { void jobs.reload(); void timeOff.reload(); }} tintColor={theme.primary} />}>
        <View style={{ flexDirection: "row", alignItems: "center" }}>
          <T variant="h2" style={{ flex: 1 }}>{t("schedule.title")}</T>
          <SosButton />
        </View>
        <Segmented options={[{ value: "day", label: t("schedule.day") }, { value: "week", label: t("schedule.week") }]} value={view} onChange={setView} />

        {view === "day"
          ? arrows(() => setDay(addDays(day, -1)), () => setDay(addDays(day, 1)), label(day))
          : arrows(
              () => setWeekStart(addDays(weekStart, -7)),
              () => setWeekStart(addDays(weekStart, 7)),
              `${tx.dt(dateAtNoon(weekStart), { time: false, weekday: false })} – ${tx.dt(dateAtNoon(addDays(weekStart, 6)), { time: false, weekday: false })}`,
            )}

        <Loader loading={jobs.loading} error={jobs.error} onRetry={() => void jobs.reload()} hasData={!!jobs.data}>
          {view === "day" ? (
            <View style={{ gap: 12 }}>
              {isOff(day) ? <Pill tone="neutral" label={t("schedule.dayOff")} /> : null}
              {list.length ? (
                list.map((j) => (
                  <View key={j.id} style={{ flexDirection: "row", gap: 12 }}>
                    <T variant="bodyS" muted style={{ width: 44, paddingTop: 18 }}>{tx.time(j.startAt)}</T>
                    <View style={{ flex: 1 }}>
                      <JobCard job={j} compact />
                    </View>
                  </View>
                ))
              ) : (
                <Empty title={t("schedule.noJobs")} body={work.online ? t("schedule.stayOnline") : t("schedule.goOnline")} />
              )}
              {avail && !isOff(day) && list.length ? (
                <Card>
                  <T variant="bodyS" muted>{t("schedule.openUntil", { time: avail.to })}</T>
                </Card>
              ) : null}
            </View>
          ) : (
            <View style={{ gap: 10 }}>
              <View style={{ flexDirection: "row", gap: 10 }}>
                <Stat label={t("schedule.jobsHours")} value={t("schedule.jobsHoursValue", { jobs: list.length, hours: tx.hours(totalMin) })} />
                <Stat label={t("schedule.expected")} value={tx.money(expected)} />
              </View>
              {Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)).map((d) => {
                const dayJobs = list.filter((j) => dubaiDate(j.startAt) === d);
                return (
                  <Card key={d} onPress={() => { setDay(d); setView("day"); }}>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                      <T variant="h4" style={{ flex: 1 }}>{label(d)}</T>
                      {isOff(d) ? <Pill label={t("schedule.dayOff")} /> : dayJobs.length ? <Pill tone="primary" label={t("schedule.nJobs", { n: dayJobs.length })} /> : <Pill tone="neutral" label={t("schedule.free")} />}
                    </View>
                    {dayJobs.map((j) => (
                      <T key={j.id} variant="bodyS" muted>
                        {tx.time(j.startAt)} · {tx.service(j)} · {j.area} · {tx.money(j.payoutFils)}
                        {["completed", "closed"].includes(j.status) ? ` · ${t("schedule.done")}` : ""}
                      </T>
                    ))}
                  </Card>
                );
              })}
            </View>
          )}
        </Loader>
        <OutlineButton label={t("schedule.editAvailability")} onPress={() => router.push("/availability")} />
      </ScrollView>
    </SafeAreaView>
  );
}
