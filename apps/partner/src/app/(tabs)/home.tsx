import { useEffect, useState } from "react";
import { Pressable, RefreshControl, ScrollView, View } from "react-native";
import { router } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { Avatar, ErrorBanner, GlassButton, Hero, Icon, SectionHeader, T, useTheme } from "@petals/mobile";
import { useT } from "../../lib/i18n";
import { usePartner } from "../../lib/partner";
import { useWork } from "../../lib/work";
import { useApi } from "../../hooks/useApi";
import { addDays, dubaiDate } from "../../lib/dates";
import type { Catalog, Earnings, JobListItem } from "../../lib/types";
import { Banner, SosButton } from "../../components/common";
import { Card, IconBadge, PillButton, StatTile } from "../../components/ui";
import { EmptyState } from "../../components/EmptyState";
import { ACTIVE_STATUSES, JobCard } from "../../components/JobCard";

export default function Home() {
  const tx = useT();
  const { t } = tx;
  const theme = useTheme();
  const { me, refresh: refreshMe } = usePartner();
  const work = useWork();
  const today = dubaiDate();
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
  const todays = list.filter((j) => dubaiDate(j.startAt) === today && j.status !== "cancelled");
  const doneToday = todays.filter((j) => j.completedAt || ["completed", "closed"].includes(j.status)).length;
  const upNext = list.find((j) => (ACTIVE_STATUSES as readonly string[]).includes(j.status) && !j.completedAt);
  const tomorrow = list.filter((j) => dubaiDate(j.startAt) === addDays(today, 1) && j !== upNext && j.status !== "cancelled");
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
  const tier = me.stats?.tier ?? me.tier;

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <ScrollView contentContainerStyle={{ paddingBottom: 28 }} refreshControl={<RefreshControl refreshing={false} onRefresh={reloadAll} tintColor={theme.primary} />}>
        <Hero>
          <SafeAreaView edges={["top"]}>
            <View style={{ paddingHorizontal: 20, paddingTop: 8, paddingBottom: 22, flexDirection: "row", alignItems: "center", gap: 12 }}>
              <Avatar name={me.profile.fullName ?? me.name} size={52} verified />
              <View style={{ flex: 1 }}>
                <T variant="bodyS" muted numberOfLines={1}>{tx.dt(new Date(), { time: false })}</T>
                <T variant="h2" style={{ fontWeight: "800" }} numberOfLines={2}>{t("home.hi", { name: first })}</T>
              </View>
              <GlassButton icon="notifications-outline" label={t("profile.notifications")} badge={work.unreadNotifications > 0} onPress={() => router.push("/notifications")} />
              <SosButton bookingId={sosBooking} size={48} />
            </View>
          </SafeAreaView>
        </Hero>

        <View style={{ padding: 20, gap: 16 }}>
          {me.status === "suspended" ? <Banner tone="error" text={t("home.suspended")} /> : null}
          {expiring.map((d) => (
            <Pressable key={d.id} accessibilityRole="button" onPress={() => router.push("/documents")}>
              <Banner
                tone={d.daysLeft! < 0 ? "error" : "warning"}
                text={d.daysLeft! < 0 ? t("home.docExpired", { doc: t(`doc.${d.type}`) }) : t("home.docExpiring", { doc: t(`doc.${d.type}`), n: d.daysLeft! })}
              />
            </Pressable>
          ))}

          <Card style={{ backgroundColor: work.online ? theme.primarySoft : theme.surface, padding: 20, gap: 14 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
              <View style={{ flex: 1, gap: 4 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                  <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: work.online ? "#22C55E" : theme.border }} />
                  <T variant="h3" style={{ fontWeight: "800", flexShrink: 1 }}>{work.online ? t("home.online") : t("home.offline")}</T>
                </View>
                <T variant="bodyS" muted>
                  {work.online ? (zones.length ? t("home.gettingOffersIn", { areas: zones.join(", ") }) : t("home.gettingOffers")) : t("home.goOnlineHint")}
                </T>
              </View>
              <Pressable
                accessibilityRole="switch"
                accessibilityLabel={work.online ? t("home.goOffline") : t("home.goOnline")}
                accessibilityState={{ checked: work.online, busy: toggling }}
                disabled={toggling}
                onPress={() => void toggle()}
                style={{ width: 76, height: 44, borderRadius: 22, padding: 4, backgroundColor: work.online ? theme.primary : theme.raised, opacity: toggling ? 0.6 : 1, justifyContent: "center" }}
              >
                <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: "#FFFFFF", alignSelf: work.online ? "flex-end" : "flex-start", alignItems: "center", justifyContent: "center" }}>
                  <Icon name={work.online ? "flash" : "moon-outline"} size={18} color={work.online ? theme.primary : "#64748B"} />
                </View>
              </Pressable>
            </View>
            {work.online && work.sharingLocation ? (
              <View style={{ flexDirection: "row", gap: 6, alignItems: "center" }}>
                <Icon name="location" size={14} color={theme.primary} />
                <T variant="caption" muted style={{ flex: 1 }}>{t("home.locationOn")}</T>
              </View>
            ) : null}
            <ErrorBanner message={error} />
            <PillButton label={work.online ? t("home.goOffline") : t("home.goOnline")} tone={work.online ? "outline" : "primary"} icon={work.online ? "pause" : "flash"} onPress={() => void toggle()} loading={toggling} />
          </Card>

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
            <StatTile icon="cash-outline" label={t("home.today")} value={earnings.data ? tx.money(earnings.data.totalFils) : "—"} />
            <StatTile icon="briefcase-outline" tone="info" label={t("home.jobs")} value={jobs.data ? t("home.jobsOf", { done: doneToday, total: todays.length }) : "—"} />
            <StatTile icon="star" tone="warning" label={t("home.rating")} value={me.stats?.rating != null ? String(me.stats.rating) : t("home.noRating")} />
          </View>

          <SectionHeader title={t("home.upNext")} />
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
              <SectionHeader title={t("home.tomorrow")} />
              {tomorrow.map((j) => <JobCard key={j.id} job={j} />)}
            </>
          ) : null}

          {me.stats ? (
            <Card onPress={() => router.push("/earnings")} style={{ flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: theme.primarySoft }}>
              <IconBadge name={tier === "gold" ? "trophy" : "trending-up"} tone={tier === "gold" ? "warning" : "primary"} size={44} />
              <T variant="bodyS" style={{ flex: 1, fontWeight: "600" }}>{t("home.performanceTip", { pct: me.stats.onTimePct })}</T>
              <Icon name="chevron-forward" size={18} color={theme.textMuted} />
            </Card>
          ) : null}
        </View>
      </ScrollView>
    </View>
  );
}
