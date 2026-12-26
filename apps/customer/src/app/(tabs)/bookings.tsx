import { useState } from "react";
import { View } from "react-native";
import { router } from "expo-router";
import { Pill, Segmented, T } from "@petals/mobile";
import { BookingCard } from "../../components/booking";
import { Async, Btn, Card, Empty, Inline, Page } from "../../components/ui";
import { useQuery } from "../../hooks/useQuery";
import { clockTime, weekdayName } from "../../lib/dates";
import { useT } from "../../lib/i18n";
import type { BookingRow, Subscription } from "../../lib/types";

type Tab = "upcoming" | "past" | "subs";
import { useWide } from "../../components/site";

export default function Bookings() {
  const tr = useT();
  const { t } = tr;
  const wide = useWide();
  const [tab, setTab] = useState<Tab>("upcoming");
  const list = useQuery<BookingRow[]>(tab === "subs" ? null : `/v1/bookings?scope=${tab}`, { live: true });
  const subs = useQuery<Subscription[]>(tab === "subs" ? "/v1/subscriptions" : null, { live: true });
  const q = tab === "subs" ? subs : list;

  return (
    <Page title={t("tabs.bookings")} maxWidth={1040} edges={["top"]} onRefresh={q.refresh} refreshing={q.refreshing}>
      <Segmented
        options={[
          { value: "upcoming", label: t("bookings.upcoming") },
          { value: "past", label: t("bookings.past") },
          { value: "subs", label: t("bookings.subscriptions") },
        ]}
        value={tab}
        onChange={setTab}
      />
      {tab !== "subs" ? (
        <Async data={list.data} error={list.error} loading={list.loading} onRetry={() => list.reload()}>
          {(rows) =>
            rows.length ? (
              <View style={{ flexDirection: wide ? "row" : "column", flexWrap: wide ? "wrap" : "nowrap", gap: 12 }}>
                {rows.map((b) => (
                  <View key={b.id} style={wide ? { width: "49%" } : undefined}>
                    <BookingCard b={b} onPress={() => router.push({ pathname: "/booking/[id]", params: { id: b.id } })} />
                  </View>
                ))}
              </View>
            ) : (
              <Empty
                title={tab === "upcoming" ? t("bookings.emptyUpcoming") : t("bookings.emptyPast")}
                body={t("bookings.emptyBody")}
                action={<Btn small label={t("bookings.bookClean")} onPress={() => router.push("/home")} />}
              />
            )
          }
        </Async>
      ) : (
        <Async data={subs.data} error={subs.error} loading={subs.loading} onRetry={() => subs.reload()}>
          {(rows) =>
            rows.length ? (
              <View style={{ gap: 12 }}>
                {rows.map((s) => (
                  <Card key={s.id} onPress={() => router.push({ pathname: "/subscriptions/[id]", params: { id: s.id } })}>
                    <Inline style={{ justifyContent: "space-between" }}>
                      <T variant="h4" style={{ flex: 1 }}>{tr.pick(s.serviceEn, s.serviceEs)}</T>
                      <Pill label={t(`sub.status.${s.status}`)} tone={s.status === "active" ? (s.pausedUntil ? "warning" : "success") : "neutral"} />
                    </Inline>
                    <T variant="bodyS" muted>
                      {t(`freq.${s.frequency}`)} · {weekdayName(s.dayOfWeek, tr.locale)} · {clockTime(s.startTime, tr.locale)}
                    </T>
                    {s.upcoming[0] ? <T variant="bodyS">{t("sub.nextVisit", { date: tr.date(s.upcoming[0].startAt) })}</T> : null}
                  </Card>
                ))}
              </View>
            ) : (
              <Empty title={t("bookings.emptySubs")} body={t("bookings.emptySubsBody")} />
            )
          }
        </Async>
      )}
    </Page>
  );
}
