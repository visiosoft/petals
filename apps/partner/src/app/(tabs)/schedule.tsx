import { useEffect, useState } from "react";
import { Pressable, RefreshControl, ScrollView, View } from "react-native";
import { router } from "expo-router";
import { GlassButton, Icon, Segmented, T, useTheme } from "@petals/mobile";
import { useT } from "../../lib/i18n";
import { usePartner } from "../../lib/partner";
import { useWork } from "../../lib/work";
import { useApi } from "../../hooks/useApi";
import { TIME_ZONE } from "@petals/shared";
import { addDays, clockTime, dateAtNoon, localDate, weekday } from "../../lib/dates";
import type { JobListItem, TimeOff } from "../../lib/types";
import { Loader, SosButton } from "../../components/common";
import { EmptyState } from "../../components/EmptyState";
import { JobCard } from "../../components/JobCard";
import { LightStatusBar } from "../../components/LightStatusBar";
import { Card, IconBadge, PillButton, StatTile, StatusPill, TabHeader } from "../../components/ui";

export default function Schedule() {
  const tx = useT();
  const { t } = tx;
  const theme = useTheme();
  const { me } = usePartner();
  const work = useWork();
  const today = localDate();
  const [view, setView] = useState<"day" | "week">("day");
  const [day, setDay] = useState(today);
  const [weekStart, setWeekStart] = useState(today);
  const from = view === "day" ? day : weekStart;
  const days = view === "day" ? 1 : 7;
  const jobs = useApi<JobListItem[]>(`/v1/partner/jobs?from=${from}&days=${days}`);
  const timeOff = useApi<TimeOff[]>("/v1/partner/time-off");
  // The seven day chips around the selected day each get a dot when they have a job.
  const around = useApi<JobListItem[]>(`/v1/partner/jobs?from=${addDays(day, -3)}&days=7`);
  const busyDays = new Set((around.data ?? []).filter((j) => j.status !== "cancelled").map((j) => localDate(j.startAt)));

  useEffect(() => {
    void jobs.reload();
    void around.reload();
  }, [work.jobsVersion]); // eslint-disable-line react-hooks/exhaustive-deps

  const avail = me?.availability;
  const isOff = (d: string) =>
    (avail && !avail.days.includes(weekday(d))) || (timeOff.data ?? []).some((o) => o.fromDate <= d && o.toDate >= d);
  const list = (jobs.data ?? []).filter((j) => j.status !== "cancelled");
  const label = (d: string) => (d === today ? t("schedule.today", { date: tx.dt(dateAtNoon(d), { time: false }) }) : tx.dt(dateAtNoon(d), { time: false }));
  const loc = tx.locale === "es" ? "es-US" : "en-US";
  const dayName = (d: string) => new Intl.DateTimeFormat(loc, { weekday: "short", timeZone: TIME_ZONE }).format(dateAtNoon(d));

  const arrows = (onPrev: () => void, onNext: () => void, title: string) => (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
      <GlassButton icon="chevron-back" label={t("schedule.prev")} onPress={onPrev} />
      <T variant="h4" style={{ flex: 1, textAlign: "center", fontWeight: "800" }}>{title}</T>
      <GlassButton icon="chevron-forward" label={t("schedule.next")} onPress={onNext} />
    </View>
  );

  /** Row of 7 day chips around the selected day. */
  const strip = (
    <View style={{ flexDirection: "row", gap: 6 }}>
      {Array.from({ length: 7 }, (_, i) => addDays(day, i - 3)).map((d) => {
        const on = d === day;
        const has = busyDays.has(d);
        return (
          <Pressable
            key={d}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            accessibilityLabel={label(d)}
            onPress={() => setDay(d)}
            style={{ flex: 1, minHeight: 64, borderRadius: 18, alignItems: "center", justifyContent: "center", gap: 2, backgroundColor: on ? theme.primary : theme.surface, opacity: isOff(d) && !on ? 0.55 : 1 }}
          >
            <T variant="caption" style={{ color: on ? theme.onPrimary : theme.textMuted, fontWeight: "700" }} numberOfLines={1}>{dayName(d)}</T>
            <T variant="bodyL" style={{ color: on ? theme.onPrimary : theme.text, fontWeight: "800" }}>{Number(d.slice(8))}</T>
            <View style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: has ? (on ? theme.onPrimary : theme.accent) : "transparent" }} />
          </Pressable>
        );
      })}
    </View>
  );

  const totalMin = list.reduce((s, j) => s + j.durationMin, 0);
  const expected = list.reduce((s, j) => s + j.payoutFils, 0);

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <LightStatusBar />
      <ScrollView contentContainerStyle={{ paddingBottom: 28 }} refreshControl={<RefreshControl refreshing={false} onRefresh={() => { void jobs.reload(); void around.reload(); void timeOff.reload(); }} tintColor={theme.primary} />}>
        <TabHeader title={t("schedule.title")} right={<SosButton />}>
          <Segmented options={[{ value: "day", label: t("schedule.day") }, { value: "week", label: t("schedule.week") }]} value={view} onChange={setView} />
        </TabHeader>
        <View style={{ padding: 16, gap: 14 }}>
          {view === "day"
            ? (
              <>
                {arrows(() => setDay(addDays(day, -1)), () => setDay(addDays(day, 1)), label(day))}
                {strip}
              </>
            )
            : arrows(
                () => setWeekStart(addDays(weekStart, -7)),
                () => setWeekStart(addDays(weekStart, 7)),
                `${tx.dt(dateAtNoon(weekStart), { time: false, weekday: false })} – ${tx.dt(dateAtNoon(addDays(weekStart, 6)), { time: false, weekday: false })}`,
              )}

          <Loader loading={jobs.loading} error={jobs.error} onRetry={() => void jobs.reload()} hasData={!!jobs.data}>
            {view === "day" ? (
              <View style={{ gap: 12 }}>
                {isOff(day) ? <StatusPill tone="neutral" icon="moon-outline" label={t("schedule.dayOff")} /> : null}
                {list.length ? (
                  list.map((j, i) => (
                    <View key={j.id} style={{ flexDirection: "row", gap: 10 }}>
                      <View style={{ width: 52, alignItems: "center" }}>
                        <T variant="bodyS" style={{ fontWeight: "800", color: theme.primary }}>{tx.time(j.startAt)}</T>
                        <View style={{ flex: 1, width: 3, borderRadius: 2, marginTop: 6, backgroundColor: ["completed", "closed"].includes(j.status) ? theme.border : theme.primary, opacity: i === list.length - 1 ? 0.35 : 1 }} />
                      </View>
                      <View style={{ flex: 1 }}>
                        <JobCard job={j} compact />
                      </View>
                    </View>
                  ))
                ) : (
                  <EmptyState title={t("schedule.noJobs")} body={work.online ? t("schedule.stayOnline") : t("schedule.goOnline")} />
                )}
                {avail && !isOff(day) && list.length ? (
                  <Card style={{ flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: theme.primarySoft }}>
                    <IconBadge name="time-outline" />
                    <T variant="bodyS" style={{ flex: 1 }}>{t("schedule.openUntil", { time: clockTime(avail.to, tx.locale) })}</T>
                  </Card>
                ) : null}
              </View>
            ) : (
              <View style={{ gap: 12 }}>
                <View style={{ flexDirection: "row", gap: 10 }}>
                  <StatTile icon="briefcase-outline" label={t("schedule.jobsHours")} value={t("schedule.jobsHoursValue", { jobs: list.length, hours: tx.hours(totalMin) })} />
                  <StatTile icon="cash-outline" tone="success" label={t("schedule.expected")} value={tx.money(expected)} />
                </View>
                {Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)).map((d) => {
                  const dayJobs = list.filter((j) => localDate(j.startAt) === d);
                  return (
                    <Card key={d} onPress={() => { setDay(d); setView("day"); }}>
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                        <T variant="h4" style={{ flex: 1, fontWeight: "800" }}>{label(d)}</T>
                        {isOff(d) ? <StatusPill label={t("schedule.dayOff")} /> : dayJobs.length ? <StatusPill tone="primary" label={t("schedule.nJobs", { n: dayJobs.length })} /> : <StatusPill tone="neutral" label={t("schedule.free")} />}
                      </View>
                      {dayJobs.map((j) => (
                        <View key={j.id} style={{ flexDirection: "row", gap: 10 }}>
                          <View style={{ width: 4, borderRadius: 2, backgroundColor: theme.primary }} />
                          <T variant="bodyS" muted style={{ flex: 1 }}>
                            {tx.time(j.startAt)} · {tx.service(j)} · {j.area} · {tx.money(j.payoutFils)}
                            {["completed", "closed"].includes(j.status) ? ` · ${t("schedule.done")}` : ""}
                          </T>
                        </View>
                      ))}
                    </Card>
                  );
                })}
              </View>
            )}
          </Loader>
          <PillButton tone="soft" icon="calendar-outline" label={t("schedule.editAvailability")} onPress={() => router.push("/availability")} />
        </View>
      </ScrollView>
    </View>
  );
}
