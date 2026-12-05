import { useEffect, useState } from "react";
import { Pressable, RefreshControl, ScrollView, StyleSheet, View, Platform } from "react-native";
import { router } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { ErrorBanner, Icon, T, useTheme, type IconName } from "@petals/mobile";
import { useT } from "../../lib/i18n";
import { usePartner } from "../../lib/partner";
import { useWork } from "../../lib/work";
import { useApi } from "../../hooks/useApi";
import { addDays, localDate } from "../../lib/dates";
import type { Catalog, Earnings, JobListItem } from "../../lib/types";
import { Banner, SosButton } from "../../components/common";
import { BrandGradient, Card, HeaderButton, IconBadge, ON_HEADER_MUTED, OVERLAP, PillButton, SummaryCard, SummaryStats } from "../../components/ui";
import { LightStatusBar } from "../../components/LightStatusBar";
import { EmptyState } from "../../components/EmptyState";
import { ACTIVE_STATUSES, JobCard } from "../../components/JobCard";

export default function Home() {
  const tx = useT();
  const { t } = tx;
  const theme = useTheme();
  const { me, refresh: refreshMe } = usePartner();
  const work = useWork();
  const today = localDate();
  const jobs = useApi<JobListItem[]>(`/v1/partner/jobs?from=${today}&days=2`);
  const earnings = useApi<Earnings>("/v1/partner/earnings?period=today");
  const catalog = useApi<Catalog>("/v1/partner/catalog", { refocus: false });
  const [toggling, setToggling] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void jobs.reload();
  }, [work.jobsVersion]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!me) return null;
  const first = (me.profile.fullName ?? me.name ?? "").split(" ")[0] ?? "";
  const list = jobs.data ?? [];
  const todays = list.filter((j) => localDate(j.startAt) === today && j.status !== "cancelled");
  const doneToday = todays.filter((j) => j.completedAt || ["completed", "closed"].includes(j.status)).length;
  const upNext = list.find((j) => (ACTIVE_STATUSES as readonly string[]).includes(j.status) && !j.completedAt);
  const tomorrow = list.filter((j) => localDate(j.startAt) === addDays(today, 1) && j !== upNext && j.status !== "cancelled");
  const zones = (catalog.data?.zones ?? []).filter((z) => me.profile.zoneIds.includes(z.id)).map((z) => tx.name(z));
  const expiring = me.documents.filter((d) => d.daysLeft != null && d.daysLeft <= 30 && d.status !== "rejected");

  const toggle = async () => {
    setError(null);
    setToggling(true);
    try {
      await work.setOnline(!work.online);
    } catch (e) {
      setError(tx.err(e));
      if ((e as { code?: string }).code === "document_expired") void refreshMe();
    } finally {
      setToggling(false);
    }
  };

  const reloadAll = () => {
    void jobs.reload();
    void earnings.reload();
    void refreshMe();
    void work.refreshOffers();
  };

  const sosBooking = upNext?.status && ["on_the_way", "arrived", "in_progress"].includes(upNext.status) ? upNext.id : null;

  const alerts = [
    ...(me.status === "suspended" ? [{ key: "suspended", bad: true, text: t("home.suspended"), onPress: undefined }] : []),
    ...expiring.map((d) => ({
      key: d.id,
      bad: d.daysLeft! < 0,
      text: d.daysLeft! < 0 ? t("home.docExpired", { doc: t(`doc.${d.type}`) }) : t("home.docExpiring", { doc: t(`doc.${d.type}`), n: d.daysLeft! }),
      onPress: () => router.push("/documents"),
    })),
  ];

  const statusLine = work.online
    ? zones.length ? t("home.gettingOffersIn", { areas: zones.join(", ") }) : t("home.gettingOffers")
    : t("home.goOnlineHint");

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <LightStatusBar />
      <ScrollView contentContainerStyle={{ paddingBottom: 20 }} refreshControl={<RefreshControl refreshing={false} onRefresh={reloadAll} tintColor={theme.primary} />}>
        <BrandGradient style={styles.top}>
          <SafeAreaView edges={["top"]}>
            <View style={styles.header}>
              <Pressable accessibilityRole="button" accessibilityLabel={t("tabs.profile")} onPress={() => router.push("/profile")} style={styles.avatar}>
                <T variant="h4" style={{ color: "#0F766E", fontWeight: "800" }}>{first.slice(0, 1).toUpperCase()}</T>
              </Pressable>
              <View style={{ flex: 1 }}>
                <T variant="caption" numberOfLines={1} style={{ color: ON_HEADER_MUTED }}>{t("home.welcomeShort")}</T>
                <T variant="h3" numberOfLines={1} style={{ color: "#FFFFFF", fontWeight: "800" }}>{t("home.hi", { name: first })}</T>
              </View>
              {Platform.OS === "web" ? <HeaderButton icon="sync" label={t("home.refresh")} onPress={reloadAll} /> : null}
              <HeaderButton icon="notifications-outline" label={t("profile.notifications")} onPress={() => router.push("/notifications")} badge={work.unreadNotifications > 0} />
              <SosButton bookingId={sosBooking} size={42} />
            </View>
            <Pressable
              accessibilityRole="switch"
              accessibilityState={{ checked: work.online, busy: toggling, disabled: toggling }}
              accessibilityLabel={work.online ? t("home.goOffline") : t("home.goOnline")}
              disabled={toggling}
              onPress={() => void toggle()}
              style={({ pressed }) => [styles.duty, { opacity: toggling || pressed ? 0.7 : 1 }]}
            >
              <View style={[styles.dutyDot, { backgroundColor: work.online ? "#4ADE80" : "#94A3B8" }]} />
              <View style={{ flex: 1, gap: 2 }}>
                <T variant="h4" style={{ color: "#FFFFFF", fontWeight: "800" }}>{work.online ? t("home.online") : t("home.offline")}</T>
                <T variant="caption" numberOfLines={1} style={{ color: ON_HEADER_MUTED }}>{statusLine}</T>
              </View>
              <View style={[styles.track, { backgroundColor: work.online ? "#22C55E" : "rgba(255,255,255,0.28)", alignItems: work.online ? "flex-end" : "flex-start" }]}>
                <View style={styles.thumb} />
              </View>
            </Pressable>
          </SafeAreaView>
        </BrandGradient>

        <SummaryCard>
          <Pressable accessibilityRole="button" onPress={() => router.push("/earnings")} style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
            <View style={{ flex: 1 }}>
              <T variant="caption" muted>{t("home.todayEarnings")}</T>
              <T variant="h1" numberOfLines={1} adjustsFontSizeToFit style={{ fontWeight: "800" }}>{earnings.data ? tx.money(earnings.data.totalFils) : "—"}</T>
            </View>
            <View style={[styles.go, { backgroundColor: theme.primarySoft }]}>
              <Icon name="arrow-forward" size={20} color={theme.primary} />
            </View>
          </Pressable>
          <SummaryStats
            divided
            items={[
              { icon: "briefcase-outline", label: t("home.jobs"), value: jobs.data ? t("home.jobsOf", { done: doneToday, total: todays.length }) : "—", onPress: () => router.push("/schedule") },
              { icon: "star", tint: "#F5A623", label: t("home.rating"), value: me.stats?.rating != null ? String(me.stats.rating) : t("home.noRating"), onPress: () => router.push("/profile") },
            ]}
          />
        </SummaryCard>

        <View style={{ padding: 16, gap: 14 }}>
          <ErrorBanner message={error} />
          {work.locationBlocked ? <Banner tone="warning" text={t("home.locationBlocked")} /> : null}
          {alerts.map((a) => (
            <Pressable key={a.key} accessibilityRole={a.onPress ? "button" : "alert"} onPress={a.onPress} style={[styles.alert, { backgroundColor: a.bad ? theme.errorBg : "#FFEDB8" }]}>
              <Icon name="warning" size={20} color={a.bad ? theme.errorText : "#B45309"} />
              <T variant="caption" style={{ flex: 1, fontWeight: "700", color: a.bad ? theme.errorText : "#3F2A06" }}>{a.text}</T>
              {a.onPress ? <Icon name="chevron-forward" size={16} color={a.bad ? theme.errorText : "#3F2A06"} /> : null}
            </Pressable>
          ))}

          {work.offers.length ? (
            <Card onPress={() => router.push("/offer")} style={{ backgroundColor: "#0B1413", flexDirection: "row", alignItems: "center", gap: 12 }}>
              <IconBadge name="notifications" tone="accent" size={44} />
              <View style={{ flex: 1 }}>
                <T variant="h4" style={{ color: "#5EEAD4", fontWeight: "800" }}>{t("home.newOffer", { amount: tx.money(work.offers[0]!.payoutFils) })}</T>
                <T variant="bodyS" style={{ color: "#D5E8E3" }}>
                  {tx.service(work.offers[0]!)} · {work.offers[0]!.area} · {tx.dt(work.offers[0]!.startAt)}
                </T>
              </View>
              <Icon name="chevron-forward" size={20} color="#D5E8E3" />
            </Card>
          ) : null}

          <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
            <Quick icon="calendar-outline" label={t("home.quick.availability")} onPress={() => router.push("/availability")} />
            <Quick icon="document-text-outline" label={t("home.quick.documents")} onPress={() => router.push("/documents")} badge={expiring.length > 0} />
            <Quick icon="sparkles-outline" label={t("home.quick.skills")} onPress={() => router.push("/skills")} />
            <Quick icon="chatbubbles-outline" label={t("home.quick.support")} onPress={() => router.push("/support")} />
          </View>

          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <T variant="h3" style={{ flex: 1, fontWeight: "800" }}>{t("home.upNext")}</T>
            <Pressable accessibilityRole="button" onPress={() => router.push("/schedule")} hitSlop={10}>
              <T variant="bodyS" style={{ color: theme.primary, fontWeight: "700" }}>{t("home.viewAll")}</T>
            </Pressable>
          </View>
          {jobs.error && !jobs.data ? (
            <View style={{ gap: 8 }}>
              <ErrorBanner message={tx.err(jobs.error)} />
              <PillButton tone="soft" label={t("common.retry")} onPress={() => void jobs.reload()} />
            </View>
          ) : upNext ? (
            <JobCard job={upNext} cta />
          ) : (
            <Card>
              <EmptyState title={jobs.loading ? t("common.loading") : work.online ? t("home.noJobsOnline") : t("home.noJobs")} size={72} />
            </Card>
          )}

          {tomorrow.length ? (
            <>
              <T variant="h4" style={{ fontWeight: "800" }}>{t("home.tomorrow")}</T>
              {tomorrow.map((j) => <JobCard key={j.id} job={j} />)}
            </>
          ) : null}

          {work.sharingLocation ? (
            <View style={{ flexDirection: "row", gap: 6, alignItems: "center" }}>
              <Icon name="location" size={14} color={theme.primary} />
              <T variant="caption" muted style={{ flex: 1 }}>{t(work.locationMode === "background" || Platform.OS === "web" ? "home.locationOn" : "home.locationForeground")}</T>
            </View>
          ) : null}
          {me.stats ? <T variant="caption" muted>{t("home.performanceTip", { pct: me.stats.onTimePct })}</T> : null}
        </View>
      </ScrollView>
    </View>
  );
}

/** A shortcut: rounded icon tile with a one-word label. */
function Quick({ icon, label, onPress, badge }: { icon: IconName; label: string; onPress: () => void; badge?: boolean }) {
  const theme = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={({ pressed }) => [styles.quick, { opacity: pressed ? 0.7 : 1 }]}>
      <View style={[styles.quickTile, { backgroundColor: theme.surface }]}>
        <Icon name={icon} size={24} color={theme.primary} />
        {badge ? <View style={styles.dot} /> : null}
      </View>
      <T variant="caption" numberOfLines={1} style={{ fontWeight: "700", fontSize: 11 }}>{label}</T>
    </Pressable>
  );
}

const shadow = { shadowColor: "#0F766E", shadowOpacity: 0.12, shadowRadius: 16, shadowOffset: { width: 0, height: 6 }, elevation: 3 } as const;

const styles = StyleSheet.create({
  top: { paddingHorizontal: 16, paddingBottom: OVERLAP + 14 },
  header: { paddingTop: 12, paddingBottom: 14, flexDirection: "row", alignItems: "center", gap: 10 },
  avatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: "#FFFFFF", alignItems: "center", justifyContent: "center" },
  dot: { position: "absolute", top: 9, right: 10, width: 9, height: 9, borderRadius: 5, backgroundColor: "#FACC15" },
  duty: { flexDirection: "row", alignItems: "center", gap: 12, borderRadius: 20, paddingHorizontal: 16, minHeight: 68, backgroundColor: "rgba(255,255,255,0.14)" },
  dutyDot: { width: 10, height: 10, borderRadius: 5 },
  track: { width: 56, height: 32, borderRadius: 16, padding: 3, justifyContent: "center" },
  thumb: { width: 26, height: 26, borderRadius: 13, backgroundColor: "#FFFFFF" },
  go: { width: 42, height: 42, borderRadius: 21, alignItems: "center", justifyContent: "center" },
  quick: { width: "23%", alignItems: "center", gap: 6 },
  quickTile: { width: 58, height: 58, borderRadius: 20, alignItems: "center", justifyContent: "center", ...shadow },
  alert: { flexDirection: "row", alignItems: "center", gap: 10, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 10, minHeight: 44 },
});
