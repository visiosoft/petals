import { Pressable, View } from "react-native";
import { router } from "expo-router";
import { Card, Empty, T, useAuth, useTheme } from "@petals/mobile";
import { Async, LinkBtn, Page } from "../../components/ui";
import { useQuery } from "../../hooks/useQuery";
import { dubaiDate } from "../../lib/dates";
import { useT } from "../../lib/i18n";
import type { AppNotification } from "../../lib/types";

/** Design CustAccount 5: inbox grouped Today / Earlier, mark all read. */
export default function Notifications() {
  const { api } = useAuth();
  const theme = useTheme();
  const tr = useT();
  const { t } = tr;
  const q = useQuery<AppNotification[]>("/v1/me/notifications", { live: true });
  const unread = q.data?.filter((n) => !n.readAt) ?? [];

  async function open(n: AppNotification) {
    if (!n.readAt) void api.post("/v1/me/notifications/read", { ids: [n.id] }).then(() => q.reload(true)).catch(() => undefined);
    if (n.data?.bookingId) router.push({ pathname: "/booking/[id]", params: { id: n.data.bookingId } });
    else if (n.data?.issueId) router.push({ pathname: "/issues/[id]", params: { id: n.data.issueId } });
  }

  const today = dubaiDate();
  const isToday = (iso: string) => dubaiDate(0, new Date(iso)) === today;

  return (
    <Page
      onBack
      title={t("notifications.title")}
      right={unread.length ? <LinkBtn label={t("notifications.markAll")} onPress={() => void api.post("/v1/me/notifications/read", {}).then(() => q.reload(true))} /> : undefined}
      onRefresh={q.refresh}
      refreshing={q.refreshing}
    >
      <Async data={q.data} error={q.error} loading={q.loading} onRetry={() => q.reload()}>
        {(list) =>
          list.length ? (
            <>
              {[
                { title: t("notifications.today"), items: list.filter((n) => isToday(n.createdAt)) },
                { title: t("notifications.earlier"), items: list.filter((n) => !isToday(n.createdAt)) },
              ]
                .filter((g) => g.items.length)
                .map((g) => (
                  <View key={g.title} style={{ gap: 8 }}>
                    <T variant="bodyS" muted style={{ fontWeight: "700", textTransform: "uppercase" }}>{g.title}</T>
                    <Card style={{ paddingVertical: 4, gap: 0 }}>
                      {g.items.map((n) => (
                        <Pressable key={n.id} accessibilityRole="button" onPress={() => open(n)} style={{ flexDirection: "row", gap: 10, paddingVertical: 12, minHeight: 56 }}>
                          <View style={{ width: 8, height: 8, borderRadius: 4, marginTop: 7, backgroundColor: n.readAt ? "transparent" : theme.primary }} />
                          <View style={{ flex: 1, gap: 2 }}>
                            <T style={{ fontWeight: n.readAt ? "600" : "800" }}>{n.title}</T>
                            <T variant="bodyS" muted>{n.body}</T>
                          </View>
                          <T variant="caption" muted>{isToday(n.createdAt) ? tr.time(n.createdAt) : tr.date(n.createdAt, { time: false })}</T>
                        </Pressable>
                      ))}
                    </Card>
                  </View>
                ))}
            </>
          ) : (
            <Empty title={t("notifications.empty")} body={t("notifications.emptyBody")} />
          )
        }
      </Async>
    </Page>
  );
}
