import { useEffect } from "react";
import { View } from "react-native";
import { router } from "expo-router";
import { Screen, T, useAuth, useTheme } from "@petals/mobile";
import { useT } from "../lib/i18n";
import { useWork } from "../lib/work";
import { useApi } from "../hooks/useApi";
import type { NotificationItem } from "../lib/types";
import { Loader, TopBar } from "../components/common";
import { EmptyState } from "../components/EmptyState";
import { Card, IconBadge } from "../components/ui";

/** Inbox (offers, approvals, reminders, payouts). Opening it marks everything read. */
export default function Notifications() {
  const tx = useT();
  const { t } = tx;
  const { api } = useAuth();
  const theme = useTheme();
  const work = useWork();
  const { data, error, loading, reload } = useApi<NotificationItem[]>("/v1/me/notifications");

  useEffect(() => {
    if (data?.some((n) => !n.readAt)) void api.post("/v1/me/notifications/read").catch(() => {});
    work.clearUnread();
  }, [data]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <Screen>
      <TopBar title={t("profile.notifications")} onBack={() => router.back()} sos={false} />
      <Loader loading={loading} error={error} onRetry={() => void reload()} hasData={!!data}>
        {data?.length ? (
          data.map((n) => {
            const bookingId = typeof n.data?.bookingId === "string" ? n.data.bookingId : null;
            return (
              <Card key={n.id} onPress={bookingId ? () => router.push(`/job/${bookingId}`) : undefined} style={!n.readAt ? { borderLeftWidth: 4, borderLeftColor: theme.primary } : undefined}>
                <View style={{ flexDirection: "row", gap: 12 }}>
                  <IconBadge name={bookingId ? "briefcase-outline" : "notifications-outline"} tone={n.readAt ? "neutral" : "primary"} />
                  <View style={{ flex: 1, gap: 2 }}>
                    <T variant="h4" style={{ fontWeight: "800" }}>{n.title}</T>
                    <T muted>{n.body}</T>
                    <T variant="caption" muted>{tx.dt(n.createdAt)}</T>
                  </View>
                </View>
              </Card>
            );
          })
        ) : (
          <EmptyState icon="notifications-outline" title={t("notifications.none")} />
        )}
      </Loader>
    </Screen>
  );
}
