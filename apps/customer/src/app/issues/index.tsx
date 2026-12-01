import { View } from "react-native";
import { router } from "expo-router";
import { Card, Empty, Pill, T } from "@petals/mobile";
import { Async, Btn, Inline, Page, Section } from "../../components/ui";
import { useQuery } from "../../hooks/useQuery";
import { useT } from "../../lib/i18n";
import type { IssueRow } from "../../lib/types";

/** Help and support: my reports and a way to start a new one. */
export default function Help() {
  const tr = useT();
  const { t } = tr;
  const q = useQuery<IssueRow[]>("/v1/issues", { live: true });
  return (
    <Page onBack title={t("account.help")} onRefresh={q.refresh} refreshing={q.refreshing} footer={<Btn label={t("help.new")} onPress={() => router.push("/issues/new")} />}>
      <T muted>{t("help.intro")}</T>
      <Section title={t("help.myReports")}>
        <Async data={q.data} error={q.error} loading={q.loading} onRetry={() => q.reload()}>
          {(rows) =>
            rows.length ? (
              <View style={{ gap: 10 }}>
                {rows.map((i) => (
                  <Card key={i.id} onPress={() => router.push({ pathname: "/issues/[id]", params: { id: i.id } })}>
                    <Inline style={{ justifyContent: "space-between" }}>
                      <T style={{ fontWeight: "700", flex: 1 }}>
                        #{i.ref} · {t(`issue.type.${i.type as "other"}`)}
                      </T>
                      <Pill label={t(`issue.status.${i.status}`)} tone={i.status === "resolved" ? "success" : i.status === "waiting_customer" ? "warning" : "info"} />
                    </Inline>
                    <T variant="bodyS" muted numberOfLines={2}>{i.description}</T>
                    <T variant="caption" muted>{[i.bookingRef ? `#${i.bookingRef}` : null, tr.date(i.createdAt)].filter(Boolean).join(" · ")}</T>
                  </Card>
                ))}
              </View>
            ) : (
              <Empty title={t("help.empty")} body={t("help.emptyBody")} />
            )
          }
        </Async>
      </Section>
    </Page>
  );
}
