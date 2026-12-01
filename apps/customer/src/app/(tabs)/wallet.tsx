import { View } from "react-native";
import { router } from "expo-router";
import { LinearGradient } from "expo-linear-gradient";
import { Icon, T, useTheme } from "@petals/mobile";
import { Async, Card, Empty, Page, Row, Section, colors } from "../../components/ui";
import { useQuery } from "../../hooks/useQuery";
import { useT } from "../../lib/i18n";
import type { WalletEntry } from "../../lib/types";

const KINDS = ["wallet_credit", "wallet_spend", "wallet_refund", "referral"] as const;

export default function Wallet() {
  const theme = useTheme();
  const tr = useT();
  const { t } = tr;
  const q = useQuery<{ balanceFils: number; entries: WalletEntry[] }>("/v1/me/wallet", { live: true });

  return (
    <Page edges={["top"]} onRefresh={q.refresh} refreshing={q.refreshing}>
      <T variant="h2" style={{ marginTop: 8 }}>{t("wallet.title")}</T>
      <Async data={q.data} error={q.error} loading={q.loading} onRetry={() => q.reload()}>
        {(w) => {
          const expiring = w.entries.find((e) => e.amountFils > 0 && e.expiresAt && new Date(e.expiresAt) > new Date());
          return (
            <>
              <LinearGradient colors={[theme.primary, theme.primaryAlt]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ borderRadius: 28, padding: 22, gap: 6, overflow: "hidden" }}>
                <View pointerEvents="none" style={{ position: "absolute", top: -40, right: -30, width: 150, height: 150, borderRadius: 75, backgroundColor: "rgba(255,255,255,0.12)" }} />
                <Icon name="wallet" size={28} color={theme.onPrimary} />
                <T variant="bodyS" style={{ color: theme.onPrimaryMuted }}>{t("wallet.balance")}</T>
                <T variant="display" style={{ color: theme.onPrimary }}>{tr.money(w.balanceFils)}</T>
                {expiring ? (
                  <T variant="bodyS" style={{ color: theme.onPrimaryMuted }}>
                    {t("wallet.expires", { amount: tr.money(expiring.amountFils), date: tr.date(expiring.expiresAt!, { time: false, year: true }) })}
                  </T>
                ) : null}
                <T variant="bodyS" style={{ color: theme.onPrimaryMuted }}>{t("wallet.howToUse")}</T>
              </LinearGradient>
              <Section title={t("wallet.activity")}>
                {w.entries.length ? (
                  <Card style={{ paddingVertical: 4 }}>
                    {w.entries.map((e) => (
                      <Row
                        key={e.id}
                        leading={e.amountFils >= 0 ? "arrow-down-circle-outline" : "arrow-up-circle-outline"}
                        title={(KINDS as readonly string[]).includes(e.kind) ? t(`wallet.kind.${e.kind as (typeof KINDS)[number]}`) : t("wallet.kind.other")}
                        subtitle={[e.note, tr.date(e.createdAt)].filter(Boolean).join(" · ")}
                        onPress={e.bookingId ? () => router.push({ pathname: "/booking/[id]", params: { id: e.bookingId! } }) : undefined}
                        right={<T style={{ fontWeight: "700", color: e.amountFils >= 0 ? colors.success : theme.text }}>{(e.amountFils >= 0 ? "+" : "-") + tr.money(Math.abs(e.amountFils))}</T>}
                      />
                    ))}
                  </Card>
                ) : (
                  <Empty title={t("wallet.empty")} body={t("wallet.emptyBody")} />
                )}
              </Section>
            </>
          );
        }}
      </Async>
    </Page>
  );
}
