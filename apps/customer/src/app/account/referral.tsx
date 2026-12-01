import { useState } from "react";
import { Image, Share, View } from "react-native";
import * as Clipboard from "expo-clipboard";
import { Hero, Pill, T, useTheme } from "@petals/mobile";
import { Async, Btn, Card, Inline, Page, ProgressBar, Row, Section, colors } from "../../components/ui";
import { useQuery } from "../../hooks/useQuery";
import { cleanerHero } from "../../lib/images";
import { useT } from "../../lib/i18n";
import type { Referral } from "../../lib/types";

const BONUS_AFTER = 5; // server setting referral.bonusAfter (not exposed to the app)

/** Design CustAccount 6: refer and earn — code, copy, share, friends. */
export default function ReferralScreen() {
  const theme = useTheme();
  const tr = useT();
  const { t } = tr;
  const q = useQuery<Referral>("/v1/me/referral");
  const [copied, setCopied] = useState(false);

  return (
    <Page onBack title={t("account.refer")} onRefresh={q.refresh} refreshing={q.refreshing}>
      <Async data={q.data} error={q.error} loading={q.loading} onRetry={() => q.reload()}>
        {(r) => (
          <>
            <Hero style={{ borderRadius: 28, padding: 20, flexDirection: "row", alignItems: "center", gap: 8, overflow: "hidden" }}>
              <View style={{ flex: 1, gap: 8 }}>
                <T variant="h2">{t("refer.title")}</T>
                <T>{t("refer.body")}</T>
              </View>
              <Image source={cleanerHero} resizeMode="contain" accessibilityIgnoresInvertColors style={{ width: 110, height: 130, marginEnd: -8 }} />
            </Hero>
            <Card style={{ alignItems: "center" }}>
              <T variant="bodyS" muted>{t("refer.yourCode")}</T>
              <T variant="h1" style={{ letterSpacing: 2, color: theme.primary }} selectable>{r.code ?? "—"}</T>
              <Inline gap={8}>
                <Btn
                  small
                  variant="secondary"
                  label={copied ? t("refer.copied") : t("refer.copy")}
                  disabled={!r.code}
                  onPress={async () => {
                    await Clipboard.setStringAsync(r.code ?? "");
                    setCopied(true);
                    setTimeout(() => setCopied(false), 2000);
                  }}
                />
                <Btn small label={t("refer.share")} disabled={!r.code} onPress={() => void Share.share({ message: t("refer.message", { code: r.code ?? "" }) })} />
              </Inline>
            </Card>
            <Section title={t("refer.rewards")} right={<T variant="bodyS" muted>{t("refer.progress", { n: r.rewarded, total: BONUS_AFTER })}</T>}>
              <ProgressBar value={r.rewarded / BONUS_AFTER} />
              {r.friends.length ? (
                <Card style={{ paddingVertical: 4 }}>
                  {r.friends.map((f, i) => (
                    <Row
                      key={`${f.name}-${i}`}
                      title={f.name}
                      subtitle={tr.date(f.at, { time: false })}
                      right={<Pill label={t(`refer.status.${f.status}`)} tone={f.status === "rewarded" ? "success" : f.status === "blocked" ? "error" : "neutral"} />}
                    />
                  ))}
                </Card>
              ) : (
                <T muted>{t("refer.none")}</T>
              )}
            </Section>
          </>
        )}
      </Async>
    </Page>
  );
}
