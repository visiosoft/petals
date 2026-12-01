import { useEffect, useState } from "react";
import { Pressable, RefreshControl, ScrollView, View } from "react-native";
import { router } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { Button, Card, ErrorBanner, SectionTitle, T, useTheme } from "@petals/mobile";
import { useT } from "../../lib/i18n";
import { usePartner } from "../../lib/partner";
import { useWork } from "../../lib/work";
import { useApi } from "../../hooks/useApi";
import { addDays, dubaiDate } from "../../lib/dates";
import type { Catalog, Earnings, JobListItem } from "../../lib/types";
import { Banner, SosButton, Stat } from "../../components/common";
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

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.bg }} edges={["top"]}>
      <ScrollView contentContainerStyle={{ padding: 20, gap: 16 }} refreshControl={<RefreshControl refreshing={false} onRefresh={reloadAll} tintColor={theme.primary} />}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
          <View style={{ flex: 1 }}>
            <T variant="bodyS" muted>{tx.dt(new Date(), { time: false })}</T>
            <T variant="h2">{t("home.hi", { name: first })}</T>
          </View>
          <SosButton bookingId={upNext?.status && ["on_the_way", "arrived", "in_progress"].includes(upNext.status) ? upNext.id : null} />
        </View>

        {me.status === "suspended" ? <Banner tone="error" text={t("home.suspended")} /> : null}
        {expiring.map((d) => (
          <Pressable key={d.id} accessibilityRole="button" onPress={() => router.push("/documents")}>
            <Banner
              tone={d.daysLeft! < 0 ? "error" : "warning"}
              text={d.daysLeft! < 0 ? t("home.docExpired", { doc: t(`doc.${d.type}`) }) : t("home.docExpiring", { doc: t(`doc.${d.type}`), n: d.daysLeft! })}
            />
          </Pressable>
        ))}

        <Card style={{ backgroundColor: work.online ? (theme.dark ? "#13332E" : "#F0FDFA") : theme.surface }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: work.online ? "#14B8A6" : theme.border }} />
            <T variant="h4" style={{ flex: 1 }}>{work.online ? t("home.online") : t("home.offline")}</T>
          </View>
          <T variant="bodyS" muted>
            {work.online ? (zones.length ? t("home.gettingOffersIn", { areas: zones.join(", ") }) : t("home.gettingOffers")) : t("home.goOnlineHint")}
          </T>
          {work.online && work.sharingLocation ? <T variant="caption" muted>{t("home.locationOn")}</T> : null}
          <ErrorBanner message={error} />
          <Button label={work.online ? t("home.goOffline") : t("home.goOnline")} variant={work.online ? "ghost" : "primary"} onPress={() => void toggle()} loading={toggling} />
        </Card>

        {work.offers.length ? (
          <Card onPress={() => router.push("/offer")} style={{ backgroundColor: theme.dark ? "#1E2B29" : "#0B1413" }}>
            <T variant="h4" style={{ color: "#5EEAD4" }}>{t("home.newOffer", { amount: tx.money(work.offers[0]!.payoutFils) })}</T>
            <T variant="bodyS" style={{ color: "#D5DBDA" }}>
              {tx.service(work.offers[0]!)} · {work.offers[0]!.area} · {tx.dt(work.offers[0]!.startAt)}
            </T>
          </Card>
        ) : null}

        <View style={{ flexDirection: "row", gap: 10 }}>
          <Stat label={t("home.today")} value={earnings.data ? tx.money(earnings.data.totalFils) : "—"} />
          <Stat label={t("home.jobs")} value={jobs.data ? t("home.jobsOf", { done: doneToday, total: todays.length }) : "—"} />
          <Stat label={t("home.rating")} value={me.stats?.rating != null ? `${me.stats.rating} ★` : t("home.noRating")} />
        </View>

        <SectionTitle>{t("home.upNext")}</SectionTitle>
        {jobs.error && !jobs.data ? (
          <View style={{ gap: 8 }}>
            <ErrorBanner message={tx.err(jobs.error)} />
            <Button variant="ghost" label={t("common.retry")} onPress={() => void jobs.reload()} />
          </View>
        ) : upNext ? (
          <JobCard job={upNext} cta />
        ) : (
          <Card>
            <T muted>{jobs.loading ? t("common.loading") : work.online ? t("home.noJobsOnline") : t("home.noJobs")}</T>
          </Card>
        )}

        {tomorrow.length ? (
          <>
            <SectionTitle>{t("home.tomorrow")}</SectionTitle>
            {tomorrow.map((j) => <JobCard key={j.id} job={j} />)}
          </>
        ) : null}

        {me.stats ? (
          <T variant="bodyS" muted>{t("home.performanceTip", { pct: me.stats.onTimePct })}</T>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}
