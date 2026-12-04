import { useEffect, useState } from "react";
import { Image, Pressable, RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { router } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { LinearGradient } from "expo-linear-gradient";
import { ErrorBanner, Icon, T, useTheme, type IconName } from "@petals/mobile";
import { useT } from "../../lib/i18n";
import { usePartner } from "../../lib/partner";
import { useWork } from "../../lib/work";
import { useApi } from "../../hooks/useApi";
import { addDays, localDate } from "../../lib/dates";
import type { Catalog, Earnings, JobListItem } from "../../lib/types";
import { Banner, SosButton } from "../../components/common";
import { Card, IconBadge, PillButton } from "../../components/ui";
import { skyline, worker } from "../../lib/images";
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

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <ScrollView contentContainerStyle={{ paddingBottom: 20 }} refreshControl={<RefreshControl refreshing={false} onRefresh={reloadAll} tintColor={theme.primary} />}>
        <LinearGradient colors={[theme.heroFrom, theme.bg]} style={{ overflow: "hidden" }}>
          {theme.dark ? null : <Image source={skyline} resizeMode="cover" accessibilityIgnoresInvertColors style={styles.skyline} />}
          <SafeAreaView edges={["top"]}>
            <View style={styles.header}>
              <LinearGradient colors={[theme.primaryAlt, theme.primary]} style={styles.logo}>
                <Icon name="home" size={26} color="#FFFFFF" />
              </LinearGradient>
              <View style={{ flex: 1 }}>
                <T variant="bodyS" muted numberOfLines={1}>{t("home.welcomeShort")}</T>
                <T variant="h2" style={{ fontWeight: "800" }} numberOfLines={2}>{t("home.hi", { name: first })} 👋</T>
              </View>
              <Pressable accessibilityRole="button" accessibilityLabel={t("profile.notifications")} onPress={() => router.push("/notifications")} style={[styles.bell, { backgroundColor: theme.surface }]}>
                <Icon name="notifications-outline" size={23} />
                {work.unreadNotifications > 0 ? <View style={[styles.dot, { borderColor: theme.surface }]} /> : null}
              </Pressable>
              <SosButton bookingId={sosBooking} size={48} />
            </View>
          </SafeAreaView>
        </LinearGradient>

        <View style={{ paddingHorizontal: 20, gap: 16 }}>
          {alerts.map((a) => (
            <Pressable key={a.key} accessibilityRole={a.onPress ? "button" : "alert"} onPress={a.onPress} style={[styles.alert, { backgroundColor: a.bad ? theme.errorBg : "#FFEDB8" }]}>
              <Icon name="warning" size={26} color={a.bad ? theme.errorText : "#B45309"} />
              <T variant="bodyS" style={{ flex: 1, fontWeight: "600", color: a.bad ? theme.errorText : "#3F2A06" }}>{a.text}</T>
              {a.onPress ? <Icon name="chevron-forward" size={18} color={a.bad ? theme.errorText : "#3F2A06"} /> : null}
            </Pressable>
          ))}

          <View style={[styles.statusCard, { backgroundColor: theme.surface }]}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
              <View style={[styles.statusIcon, { backgroundColor: theme.primarySoft }]}>
                <Icon name={work.online ? "flash" : "calendar"} size={30} color={theme.primary} />
              </View>
              <View style={{ flex: 1, gap: 4 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                  {work.online ? <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: "#22C55E" }} /> : null}
                  <T variant="h3" style={{ fontWeight: "800", flexShrink: 1 }}>{work.online ? t("home.online") : t("home.offline")}</T>
                </View>
                <T variant="bodyS" muted>
                  {work.online ? (zones.length ? t("home.gettingOffersIn", { areas: zones.join(", ") }) : t("home.gettingOffers")) : t("home.goOnlineHint")}
                </T>
              </View>
              <Pressable accessibilityRole="button" accessibilityLabel={t("home.refresh")} onPress={reloadAll} style={[styles.refresh, { backgroundColor: theme.primarySoft }]}>
                <Icon name="sync" size={22} />
              </Pressable>
            </View>
            {work.online && work.sharingLocation ? (
              <View style={{ flexDirection: "row", gap: 6, alignItems: "center" }}>
                <Icon name="location" size={14} color={theme.primary} />
                <T variant="caption" muted style={{ flex: 1 }}>{t("home.locationOn")}</T>
              </View>
            ) : null}
            <ErrorBanner message={error} />
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ busy: toggling, disabled: toggling }}
              disabled={toggling}
              onPress={() => void toggle()}
              style={{ opacity: toggling ? 0.6 : 1 }}
            >
              <LinearGradient colors={work.online ? [theme.primarySoft, theme.primarySoft] : ["#8B3DF6", "#5B27DD"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.bigButton}>
                <Icon name={work.online ? "pause" : "log-in-outline"} size={24} color={work.online ? theme.primary : "#FFFFFF"} />
                <T variant="h4" style={{ fontWeight: "800", color: work.online ? theme.primary : "#FFFFFF" }}>{toggling ? "…" : work.online ? t("home.goOffline") : t("home.goOnline")}</T>
              </LinearGradient>
            </Pressable>
          </View>

          {work.offers.length ? (
            <Card onPress={() => router.push("/offer")} style={{ backgroundColor: "#0E0D1C", flexDirection: "row", alignItems: "center", gap: 12 }}>
              <IconBadge name="notifications" tone="accent" size={44} />
              <View style={{ flex: 1 }}>
                <T variant="h4" style={{ color: "#B3A8FF", fontWeight: "800" }}>{t("home.newOffer", { amount: tx.money(work.offers[0]!.payoutFils) })}</T>
                <T variant="bodyS" style={{ color: "#D9D6F5" }}>
                  {tx.service(work.offers[0]!)} · {work.offers[0]!.area} · {tx.dt(work.offers[0]!.startAt)}
                </T>
              </View>
              <Icon name="chevron-forward" size={20} color="#D9D6F5" />
            </Card>
          ) : null}

          <View style={{ flexDirection: "row", gap: 10 }}>
            <Stat icon="cash-outline" label={t("home.today")} value={earnings.data ? tx.money(earnings.data.totalFils) : "—"} onPress={() => router.push("/earnings")} />
            <Stat icon="briefcase-outline" tint="#2563EB" wash="#E6EEFE" label={t("home.jobs")} value={jobs.data ? t("home.jobsOf", { done: doneToday, total: todays.length }) : "—"} onPress={() => router.push("/schedule")} />
            <Stat icon="star" tint="#F5A623" wash="#FFF2D6" label={t("home.rating")} value={me.stats?.rating != null ? String(me.stats.rating) : t("home.noRating")} onPress={() => router.push("/profile")} />
          </View>

          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <Icon name="stats-chart" size={22} color={theme.primary} />
            <T variant="h3" style={{ flex: 1, fontWeight: "800" }}>{t("home.upNext")}</T>
            <Pressable accessibilityRole="button" onPress={() => router.push("/schedule")} hitSlop={10} style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
              <T variant="bodyS" style={{ color: theme.primary, fontWeight: "700" }}>{t("home.viewAll")}</T>
              <Icon name="arrow-forward" size={15} color={theme.primary} />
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
              <EmptyState title={jobs.loading ? t("common.loading") : work.online ? t("home.noJobsOnline") : t("home.noJobs")} size={150} />
            </Card>
          )}

          {tomorrow.length ? (
            <>
              <T variant="h4" style={{ fontWeight: "800" }}>{t("home.tomorrow")}</T>
              {tomorrow.map((j) => <JobCard key={j.id} job={j} />)}
            </>
          ) : null}

          <View style={[styles.banner, { backgroundColor: theme.primarySoft }]}>
            {theme.dark ? null : <Image source={worker} resizeMode="cover" accessibilityIgnoresInvertColors style={styles.worker} />}
            <View style={{ width: theme.dark ? "100%" : "54%", alignSelf: "flex-end", gap: 10 }}>
              <T variant="h4" style={{ fontWeight: "800" }}>
                {t("home.banner.lead")} {t("home.banner.mid")} <T variant="h4" style={{ fontWeight: "800", color: theme.primary }}>{t("home.banner.accent")}</T>
              </T>
              {me.stats ? <T variant="caption" muted>{t("home.performanceTip", { pct: me.stats.onTimePct })}</T> : null}
              <Pressable accessibilityRole="button" onPress={() => router.push("/earnings")} style={[styles.learn, { backgroundColor: theme.primary }]}>
                <T variant="bodyS" style={{ color: theme.onPrimary, fontWeight: "700" }}>{t("home.banner.cta")}</T>
                <Icon name="arrow-forward" size={16} color={theme.onPrimary} />
              </Pressable>
            </View>
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

/** One of the three number tiles under the status card. */
function Stat({ icon, label, value, onPress, tint, wash }: { icon: IconName; label: string; value: string; onPress: () => void; tint?: string; wash?: string }) {
  const theme = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${label}: ${value}`} onPress={onPress} style={[styles.stat, { backgroundColor: theme.surface }]}>
      <View style={[styles.statIcon, { backgroundColor: theme.dark ? theme.raised : (wash ?? theme.primarySoft) }]}>
        <Icon name={icon} size={26} color={tint ?? theme.primary} />
      </View>
      <T variant="bodyM" numberOfLines={1} adjustsFontSizeToFit style={{ fontWeight: "800", textAlign: "center" }}>{value}</T>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 4 }}>
        <T variant="caption" muted numberOfLines={1} style={{ flexShrink: 1 }}>{label}</T>
        <Icon name="arrow-forward-circle" size={17} color={theme.primary} />
      </View>
    </Pressable>
  );
}

const shadow = { shadowColor: "#5B27DD", shadowOpacity: 0.12, shadowRadius: 16, shadowOffset: { width: 0, height: 6 }, elevation: 3 } as const;

const styles = StyleSheet.create({
  skyline: { position: "absolute", right: 0, bottom: 4, width: "72%", height: 64, opacity: 0.9 },
  header: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 34, flexDirection: "row", alignItems: "center", gap: 12 },
  logo: { width: 52, height: 52, borderRadius: 26, alignItems: "center", justifyContent: "center" },
  bell: { width: 48, height: 48, borderRadius: 24, alignItems: "center", justifyContent: "center", ...shadow },
  dot: { position: "absolute", top: 10, right: 11, width: 10, height: 10, borderRadius: 5, backgroundColor: "#EF3340", borderWidth: 1.5 },
  alert: { flexDirection: "row", alignItems: "center", gap: 12, borderRadius: 20, padding: 16 },
  statusCard: { borderRadius: 28, padding: 18, gap: 16, ...shadow },
  statusIcon: { width: 64, height: 64, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  refresh: { width: 46, height: 46, borderRadius: 23, alignItems: "center", justifyContent: "center", alignSelf: "flex-start" },
  bigButton: { minHeight: 60, borderRadius: 30, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 12 },
  stat: { flex: 1, borderRadius: 22, padding: 8, paddingBottom: 12, gap: 4, ...shadow },
  statIcon: { height: 52, borderRadius: 18, alignItems: "center", justifyContent: "center", marginBottom: 4 },
  banner: { borderRadius: 24, padding: 16, minHeight: 176, justifyContent: "center", overflow: "hidden" },
  worker: { position: "absolute", left: 0, bottom: 0, width: 156, height: 153 },
  learn: { flexDirection: "row", alignItems: "center", gap: 8, alignSelf: "flex-start", borderRadius: 99, paddingHorizontal: 18, minHeight: 42 },
});
