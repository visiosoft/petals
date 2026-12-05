import { useState } from "react";
import { RefreshControl, ScrollView, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Icon, Segmented, T, useTheme, type IconName } from "@petals/mobile";
import { useT } from "../../lib/i18n";
import { usePartner } from "../../lib/partner";
import { useApi } from "../../hooks/useApi";
import { TIME_ZONE } from "@petals/shared";
import { addDays, dateAtNoon, localDate } from "../../lib/dates";
import type { Earnings as EarningsData, Payout, RatingItem } from "../../lib/types";
import { EmptyState } from "../../components/EmptyState";
import { Bars, Loader, SosButton } from "../../components/common";
import { BrandGradient, Card, Heading, IconBadge, OVERLAP, StatTile, StatusPill, SummaryCard, SummaryStats, type Tone } from "../../components/ui";
import { LightStatusBar } from "../../components/LightStatusBar";

type Period = "today" | "week" | "month";

function Line({ icon, tone, label, value, strong }: { icon: IconName; tone: Tone; label: string; value: string; strong?: boolean }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 12, minHeight: 44 }}>
      <IconBadge name={icon} tone={tone} size={36} />
      <T variant={strong ? "h4" : "bodyM"} style={{ flex: 1, fontWeight: strong ? "800" : "500" }}>{label}</T>
      <T variant={strong ? "h4" : "bodyM"} style={{ fontWeight: "800" }}>{value}</T>
    </View>
  );
}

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
    const start = localDate(e.from);
    const end = localDate();
    const out: { label: string; value: number; date: string }[] = [];
    for (let d = start, i = 0; d <= end && i < 31; d = addDays(d, 1), i++) {
      const label = period === "week" ? new Intl.DateTimeFormat(tx.locale === "es" ? "es-US" : "en-US", { weekday: "narrow", timeZone: TIME_ZONE }).format(dateAtNoon(d)) : String(Number(d.slice(8)));
      out.push({ label, value: Math.max(0, e.byDay[d] ?? 0), date: d });
    }
    return out;
  })();
  const todayIdx = bars.findIndex((b) => b.date === localDate());

  const reloadAll = () => {
    void earnings.reload();
    void payouts.reload();
    void ratings.reload();
    void refresh();
  };

  const scoreColor = stats ? (stats.score >= 85 ? "#16A34A" : stats.score >= 70 ? theme.primary : "#D97706") : theme.primary;

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <LightStatusBar />
      <ScrollView contentContainerStyle={{ paddingBottom: 28 }} refreshControl={<RefreshControl refreshing={false} onRefresh={reloadAll} tintColor={theme.primary} />}>
        <BrandGradient>
          <SafeAreaView edges={["top"]}>
            <View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: OVERLAP + 16, gap: 14 }}>
              <View style={{ flexDirection: "row", alignItems: "center" }}>
                <T variant="h2" style={{ flex: 1, color: "#FFFFFF", fontWeight: "800" }}>{t("earnings.title")}</T>
                <SosButton size={42} />
              </View>
              <Segmented
                options={[{ value: "today", label: t("earnings.today") }, { value: "week", label: t("earnings.week") }, { value: "month", label: t("earnings.month") }]}
                value={period}
                onChange={setPeriod}
              />
            </View>
          </SafeAreaView>
        </BrandGradient>

        <SummaryCard>
          <View>
            <T variant="caption" muted>{e ? t("earnings.since", { date: tx.dt(e.from, { time: false }) }) : t("common.loading")}</T>
            <T variant="display" style={{ fontSize: 40, lineHeight: 48, fontWeight: "800" }} adjustsFontSizeToFit numberOfLines={1}>{e ? tx.money(e.totalFils) : "—"}</T>
          </View>
          {bars.length ? <Bars items={bars} highlight={todayIdx >= 0 ? todayIdx : undefined} /> : null}
          <SummaryStats
            divided
            items={[
              { icon: "briefcase-outline", label: t("home.jobs"), value: e ? String(e.jobs) : "—" },
              { icon: "wallet-outline", label: t("earnings.available"), value: e ? tx.money(Math.max(0, e.availableFils)) : "—" },
            ]}
          />
        </SummaryCard>

        <View style={{ padding: 16, gap: 14 }}>
          <Loader loading={earnings.loading} error={earnings.error} onRetry={() => void earnings.reload()} hasData={!!e}>
            {e ? (
              <View style={{ gap: 14 }}>
                <Card>
                  <Line icon="briefcase-outline" tone="primary" label={t("earnings.jobPay", { n: e.jobs })} value={tx.money(e.jobPayFils)} />
                  <Line icon="heart-outline" tone="accent" label={t("earnings.tips")} value={tx.money(e.tipsFils)} />
                  <Line icon="gift-outline" tone="warning" label={t("earnings.bonus")} value={tx.money(e.bonusFils)} />
                  <Line icon="remove-circle-outline" tone="error" label={t("earnings.deductions")} value={tx.money(e.deductionsFils)} />
                  <View style={{ height: 1, backgroundColor: theme.raised }} />
                  <Line icon="wallet-outline" tone="success" label={t("earnings.total")} value={tx.money(e.totalFils)} strong />
                  <T variant="caption" muted>{t("earnings.tipsNote")}</T>
                </Card>
                <Card style={{ backgroundColor: theme.primarySoft }}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
                    <IconBadge name="card-outline" size={44} />
                    <View style={{ flex: 1 }}>
                      <T variant="bodyS" muted>{t("earnings.available")}</T>
                      <T variant="h2" style={{ fontWeight: "800" }}>{tx.money(Math.max(0, e.availableFils))}</T>
                    </View>
                  </View>
                  {e.cashHeldFils > 0 ? <T variant="bodyS" muted>{t("earnings.cashHeld", { amount: tx.money(e.cashHeldFils) })}</T> : null}
                  <T variant="bodyS" muted>
                    {me?.bank ? t("earnings.payoutNote", { last4: me.bank.last4 }) : t("earnings.payoutNoteNoBank")}
                  </T>
                </Card>
              </View>
            ) : null}
          </Loader>

          <Heading>{t("earnings.payouts")}</Heading>
          <Loader loading={payouts.loading} error={payouts.error} onRetry={() => void payouts.reload()} hasData={!!payouts.data}>
            {payouts.data?.length ? (
              <Card>
                {payouts.data.map((p) => (
                  <View key={p.id} style={{ flexDirection: "row", alignItems: "center", gap: 12, minHeight: 56 }}>
                    <IconBadge name={p.method === "cash" ? "cash-outline" : "swap-horizontal-outline"} tone="success" />
                    <View style={{ flex: 1 }}>
                      <T variant="bodyM" style={{ fontWeight: "800" }}>{tx.money(p.amountFils)}</T>
                      <T variant="bodyS" muted>{[tx.dt(p.paidAt, { time: false, year: true }), p.method === "cash" ? t("earnings.cash") : t("earnings.bankTransfer"), p.bankReference].filter(Boolean).join(" · ")}</T>
                    </View>
                    <StatusPill tone="success" icon="checkmark" label={t("earnings.paid")} />
                  </View>
                ))}
              </Card>
            ) : (
              <Card>
                <EmptyState icon="wallet-outline" title={t("earnings.noPayouts")} size={140} />
              </Card>
            )}
          </Loader>

          {stats ? (
            <>
              <Heading>{t("perf.title")}</Heading>
              <Card>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 16 }}>
                  <View style={{ width: 92, height: 92, borderRadius: 46, borderWidth: 8, borderColor: scoreColor, alignItems: "center", justifyContent: "center" }}>
                    <T variant="h2" style={{ fontWeight: "800" }} maxFontSizeMultiplier={1.3}>{stats.score}</T>
                  </View>
                  <View style={{ flex: 1, gap: 4 }}>
                    <T muted>{t("perf.of100")}</T>
                    <T variant="h4" style={{ fontWeight: "800" }}>{stats.score >= 85 ? t("perf.excellent") : stats.score >= 70 ? t("perf.good") : t("perf.needsWork")}</T>
                    <StatusPill tone={stats.tier === "gold" ? "warning" : "primary"} icon="ribbon-outline" label={t(`tier.${(["bronze", "silver", "gold"].includes(stats.tier) ? stats.tier : "bronze") as "bronze"}`)} />
                  </View>
                </View>
                <T variant="bodyS" muted>{t("perf.why")}</T>
              </Card>
              <View style={{ flexDirection: "row", gap: 10 }}>
                <StatTile icon="star" tone="warning" label={t("perf.rating")} value={stats.rating != null ? `${stats.rating} (${stats.ratingCount})` : t("home.noRating")} />
                <StatTile icon="time-outline" label={t("perf.onTime")} value={`${stats.onTimePct}%`} />
              </View>
              <View style={{ flexDirection: "row", gap: 10 }}>
                <StatTile icon="thumbs-up-outline" tone="info" label={t("perf.acceptance")} value={`${stats.acceptancePct}%`} />
                <StatTile icon="checkmark-done" tone="success" label={t("perf.jobs")} value={String(stats.jobsDone)} />
              </View>
              {stats.strikes90d ? <T variant="bodyS" style={{ color: "#B45309" }}>{t("perf.strikes", { n: stats.strikes90d })}</T> : null}
            </>
          ) : null}

          <Heading>{t("perf.feedback")}</Heading>
          <Loader loading={ratings.loading} error={ratings.error} onRetry={() => void ratings.reload()} hasData={!!ratings.data}>
            {ratings.data?.length ? (
              ratings.data.map((r, i) => (
                <Card key={i}>
                  <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
                    <View style={{ flexDirection: "row", gap: 1 }}>
                      {[1, 2, 3, 4, 5].map((n) => <Icon key={n} name={n <= r.stars ? "star" : "star-outline"} size={16} color="#F59E0B" />)}
                    </View>
                    <T variant="bodyM" style={{ flex: 1, fontWeight: "700" }}>{(r.customer ?? "").split(" ")[0]}</T>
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
        </View>
      </ScrollView>
    </View>
  );
}
