import { useState } from "react";
import { View } from "react-native";
import { router } from "expo-router";
import { Card, Empty, ErrorBanner, T, useAuth } from "@petals/mobile";
import { Async, Avatar, Btn, Inline, LinkBtn, Page } from "../../components/ui";
import { useCatalog } from "../../hooks/useCatalog";
import { useQuery } from "../../hooks/useQuery";
import { useT } from "../../lib/i18n";
import { bookHref } from "../../lib/nav";
import type { Favourite } from "../../lib/types";

/** Design CustAccount 4: favourite cleaners — offered first when free. */
export default function Favourites() {
  const { api } = useAuth();
  const tr = useT();
  const { t } = tr;
  const { catalog } = useCatalog();
  const q = useQuery<Favourite[]>("/v1/me/favourites");
  const [error, setError] = useState<string | null>(null);

  return (
    <Page onBack title={t("account.favourites")} onRefresh={q.refresh} refreshing={q.refreshing}>
      <T muted>{t("fav.intro")}</T>
      <ErrorBanner message={error} />
      <Async data={q.data} error={q.error} loading={q.loading} onRetry={() => q.reload()}>
        {(list) =>
          list.length ? (
            <View style={{ gap: 12 }}>
              {list.map((f) => {
                const services = (catalog?.services ?? []).filter((s) => f.skills.includes(s.slug));
                const first = services[0] ?? catalog?.services.find((s) => s.category === "home");
                return (
                  <Card key={f.partnerId}>
                    <Inline>
                      <Avatar name={f.name} />
                      <View style={{ flex: 1, gap: 2 }}>
                        <T variant="h4">{f.name}</T>
                        <T variant="bodyS" muted>
                          {[f.rating ? `${f.rating} ★` : null, t("fav.jobsWithYou", { n: f.jobsWithYou }), services.map((s) => tr.name(s)).slice(0, 2).join(", ") || null].filter(Boolean).join(" · ")}
                        </T>
                      </View>
                    </Inline>
                    <Inline gap={12}>
                      {first ? <Btn small label={t("fav.book", { name: f.name.split(" ")[0]! })} onPress={() => router.push(bookHref({ serviceId: first.id, partnerId: f.partnerId }))} /> : null}
                      <LinkBtn
                        label={t("fav.removeShort")}
                        tone="danger"
                        onPress={async () => {
                          try {
                            await api.del(`/v1/me/favourites/${f.partnerId}`);
                            await q.reload(true);
                          } catch (e) {
                            setError(tr.err(e));
                          }
                        }}
                      />
                    </Inline>
                  </Card>
                );
              })}
            </View>
          ) : (
            <Empty title={t("fav.empty")} body={t("fav.emptyBody")} />
          )
        }
      </Async>
    </Page>
  );
}
