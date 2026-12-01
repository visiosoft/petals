import { useState } from "react";
import { RefreshControl, ScrollView, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Card, Divider, Money, Pill, PriceLine, Row, SectionTitle, Segmented, T, useTheme } from "@petals/mobile";
import { useT } from "../../lib/i18n";
import { usePartner } from "../../lib/partner";
import { useApi } from "../../hooks/useApi";
import { addDays, dateAtNoon, dubaiDate } from "../../lib/dates";
import type { Earnings as EarningsData, Payout, RatingItem } from "../../lib/types";
import { Bars, Loader, SosButton, Stat } from "../../components/common";

type Period = "today" | "week" | "month";

export default function Earnings() {
  const tx = useT();
  const { t } = tx;
  const theme = useTheme();
  const { me, refresh } = usePartner();
  const [period, setPeriod] = useState<Period>("week");
  const earnings = useApi<EarningsData>(`/v1/partner/earnings?period=${period}`);
  const payouts = useApi<Payout[]>("/v1/partner/payouts");
  const ratings = useApi<RatingItem[]>("/v1/partner/ratings");
  const e = earnings.data;
  const stats = me?.stats;

  const bars = (() => {
    if (!e || period === "today") return [];
    const start = dubaiDate(e.from);
    const end = dubaiDate();
    const out: { label: string; value: number; date: string }[] = [];
    for (let d = start, i = 0; d <= end && i < 31; d = addDays(d, 1), i++) {
      const label = period === "week" ? new Intl.DateTimeFormat(tx.locale === "es" ? "es-ES" : "en-GB", { weekday: "narrow", timeZone: "Asia/Dubai" }).format(dateAtNoon(d)) : String(Number(d.slice(8)));
      out.push({ label, value: Math.max(0, e.byDay[d] ?? 0), date: d });
    }
    return out;
  })();
  const todayIdx = bars.findIndex((b) => b.date === dubaiDate());

  const reloadAll = () => {
    void earnings.reload();
    void payouts.reload();
    void ratings.reload();
    void refresh();
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.bg }} edges={["top"]}>
      <ScrollView contentContainerStyle={{ padding: 20, gap: 14 }} refreshControl={<RefreshControl refreshing={false} onRefresh={reloadAll} tintColor={theme.primary} />}>
        <View style={{ flexDirection: "row", alignItems: "center" }}>
          <T variant="h2" style={{ flex: 1 }}>{t("earnings.title")}</T>
          <SosButton />
        </View>
        <Segmented
          options={[{ value: "today", label: t("earnings.today") }, { value: "week", label: t("earnings.week") }, { value: "month", label: t("earnings.month") }]}
          value={period}
          onChange={setPeriod}
        />
        <Loader loading={earnings.loading} error={earnings.error} onRetry={() => void earnings.reload()} hasData={!!e}>
          {e ? (
            <View style={{ gap: 14 }}>
              <View>
                <T variant="bodyS" muted>{t("earnings.since", { date: tx.dt(e.from, { time: false }) })}</T>
                <Money fils={e.totalFils} variant="h1" bold />
              </View>
              {bars.length ? (
                <Card>
                  <Bars items={bars} highlight={todayIdx >= 0 ? todayIdx : undefined} />
                </Card>
              ) : null}
              <Card>
                <PriceLine label={t("earnings.jobPay", { n: e.jobs })} fils={e.jobPayFils} />
                <PriceLine label={t("earnings.tips")} fils={e.tipsFils} />
                <PriceLine label={t("earnings.bonus")} fils={e.bonusFils} />
                <PriceLine label={t("earnings.deductions")} fils={e.deductionsFils} />
                <Divider />
                <PriceLine label={t("earnings.total")} fils={e.totalFils} strong />
                <T variant="caption" muted>{t("earnings.tipsNote")}</T>
              </Card>
              <Card>
                <T variant="bodyS" muted>{t("earnings.available")}</T>
                <Money fils={Math.max(0, e.availableFils)} variant="h2" bold />
                {e.cashHeldFils > 0 ? <T variant="bodyS" muted>{t("earnings.cashHeld", { amount: tx.money(e.cashHeldFils) })}</T> : null}
                <T variant="bodyS" muted>
                  {me?.bank ? t("earnings.payoutNote", { last4: me.bank.last4 }) : t("earnings.payoutNoteNoBank")}
                </T>
              </Card>
            </View>
          ) : null}
        </Loader>

        <SectionTitle>{t("earnings.payouts")}</SectionTitle>
        <Loader loading={payouts.loading} error={payouts.error} onRetry={() => void payouts.reload()} hasData={!!payouts.data}>
          {payouts.data?.length ? (
            <Card>
              {payouts.data.map((p) => (
                <Row
                  key={p.id}
                  title={tx.money(p.amountFils)}
                  subtitle={[tx.dt(p.paidAt, { time: false, year: true }), p.method === "cash" ? t("earnings.cash") : t("earnings.bankTransfer"), p.bankReference].filter(Boolean).join(" · ")}
                  right={<Pill tone="success" label={t("earnings.paid")} />}
                />
              ))}
            </Card>
          ) : (
            <Card>
              <T muted>{t("earnings.noPayouts")}</T>
            </Card>
          )}
        </Loader>

        {stats ? (
          <>
            <SectionTitle>{t("perf.title")}</SectionTitle>
            <Card>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
                <T variant="display">{stats.score}</T>
                <View style={{ flex: 1 }}>
                  <T muted>{t("perf.of100")}</T>
                  <T variant="h4">{stats.score >= 85 ? t("perf.excellent") : stats.score >= 70 ? t("perf.good") : t("perf.needsWork")}</T>
                </View>
                <Pill tone="primary" label={t(`tier.${(["bronze", "silver", "gold"].includes(stats.tier) ? stats.tier : "bronze") as "bronze"}`)} />
              </View>
              <T variant="bodyS" muted>{t("perf.why")}</T>
            </Card>
            <View style={{ flexDirection: "row", gap: 10 }}>
              <Stat label={t("perf.rating")} value={stats.rating != null ? `${stats.rating} ★ (${stats.ratingCount})` : t("home.noRating")} />
              <Stat label={t("perf.onTime")} value={`${stats.onTimePct}%`} />
            </View>
            <View style={{ flexDirection: "row", gap: 10 }}>
              <Stat label={t("perf.acceptance")} value={`${stats.acceptancePct}%`} />
              <Stat label={t("perf.jobs")} value={String(stats.jobsDone)} />
            </View>
            {stats.strikes90d ? <T variant="bodyS" style={{ color: "#B45309" }}>{t("perf.strikes", { n: stats.strikes90d })}</T> : null}
          </>
        ) : null}

        <SectionTitle>{t("perf.feedback")}</SectionTitle>
        <Loader loading={ratings.loading} error={ratings.error} onRetry={() => void ratings.reload()} hasData={!!ratings.data}>
          {ratings.data?.length ? (
            ratings.data.map((r, i) => (
              <Card key={i}>
                <View style={{ flexDirection: "row", gap: 8 }}>
                  <T variant="bodyM" style={{ flex: 1, fontWeight: "700" }}>
                    {"★".repeat(r.stars)}
                    {"☆".repeat(Math.max(0, 5 - r.stars))} · {(r.customer ?? "").split(" ")[0]}
                  </T>
                  <T variant="bodyS" muted>{tx.dt(r.createdAt, { time: false })}</T>
                </View>
                {r.comment ? <T muted>“{r.comment}”</T> : null}
              </Card>
            ))
          ) : (
            <Card>
              <T muted>{t("perf.noFeedback")}</T>
            </Card>
          )}
        </Loader>
      </ScrollView>
    </SafeAreaView>
  );
}
