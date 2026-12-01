import { useMemo, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { router } from "expo-router";
import { Card, Segmented, T, useAuth, useTheme } from "@petals/mobile";
import { BookingCard } from "../../components/booking";
import { Avatar, Btn, ErrorState, IconBtn, Inline, LoadingBlock, Page, Section, colors } from "../../components/ui";
import { useCatalog } from "../../hooks/useCatalog";
import { useQuery } from "../../hooks/useQuery";
import { dubaiHour, hoursLabel } from "../../lib/dates";
import { useT } from "../../lib/i18n";
import { bookHref } from "../../lib/nav";
import type { Address, AppNotification, BookingDetail, BookingRow, Service } from "../../lib/types";

export default function Home() {
  const { user } = useAuth();
  const theme = useTheme();
  const tr = useT();
  const { t } = tr;
  const [cat, setCat] = useState<"home" | "business">("home");
  const { catalog, error: catalogError, reload: reloadCatalog } = useCatalog();
  const addresses = useQuery<Address[]>("/v1/me/addresses");
  const upcoming = useQuery<BookingRow[]>("/v1/bookings?scope=upcoming", { live: true });
  const past = useQuery<BookingRow[]>("/v1/bookings?scope=past", { live: true });
  const notes = useQuery<AppNotification[]>("/v1/me/notifications", { live: true });

  const lastDone = past.data?.find((b) => b.status === "closed" || b.status === "completed");
  const lastDetail = useQuery<BookingDetail>(lastDone ? `/v1/bookings/${lastDone.id}` : null);
  const address = addresses.data?.find((a) => a.isDefault) ?? addresses.data?.[0];
  const unread = notes.data?.filter((n) => !n.readAt).length ?? 0;
  const active = upcoming.data?.find((b) => ["on_the_way", "arrived", "in_progress"].includes(b.status)) ?? upcoming.data?.find((b) => b.status === "requested" && b.paymentStatus === "unpaid");

  const hour = dubaiHour();
  const greeting = hour < 12 ? t("home.morning") : hour < 18 ? t("home.afternoon") : t("home.evening");
  const services = useMemo(() => (catalog?.services ?? []).filter((s) => s.category === cat), [catalog, cat]);
  const weekly = catalog?.services.find((s) => s.category === "home" && s.pricingModel === "hourly");

  const refresh = () => {
    addresses.refresh();
    upcoming.refresh();
    past.refresh();
    notes.refresh();
    void reloadCatalog();
  };

  return (
    <Page edges={["top"]} onRefresh={refresh} refreshing={upcoming.refreshing}>
      <Inline style={{ justifyContent: "space-between", marginTop: 8 }}>
        <View style={{ flex: 1 }}>
          <T variant="bodyS" muted>{greeting}</T>
          <T variant="h2">{user?.name?.split(" ")[0] ?? t("home.there")}</T>
        </View>
        <IconBtn glyph="🔔︎" label={t("notifications.title")} badge={unread} onPress={() => router.push("/account/notifications")} />
      </Inline>

      <Pressable accessibilityRole="button" onPress={() => router.push("/addresses")} style={{ minHeight: 44, justifyContent: "center" }}>
        <T style={{ fontWeight: "600" }} numberOfLines={1}>
          📍︎ {address ? `${address.line1}${address.area ? `, ${address.area}` : ""}` : t("home.addAddress")} ›
        </T>
      </Pressable>

      {active ? <BookingCard b={active} onPress={() => router.push({ pathname: "/booking/[id]", params: { id: active.id } })} /> : null}

      <Segmented
        options={[
          { value: "home", label: t("home.tab.home") },
          { value: "business", label: t("home.tab.business") },
        ]}
        value={cat}
        onChange={setCat}
      />

      {catalog ? (
        services.length ? (
          <View style={styles.grid}>
            {services.map((s) => (
              <ServiceTile key={s.id} s={s} onPress={() => router.push({ pathname: "/service/[id]", params: { id: s.id } })} />
            ))}
          </View>
        ) : (
          <T muted>{t("home.noServices")}</T>
        )
      ) : catalogError ? (
        <ErrorState error={catalogError} onRetry={reloadCatalog} />
      ) : (
        <LoadingBlock />
      )}

      {lastDetail.data?.service ? (
        <Section title={t("home.bookAgain")}>
          <Card>
            <Inline>
              <Avatar name={lastDetail.data.partners[0]?.name ?? tr.name(lastDetail.data.service)} />
              <View style={{ flex: 1, gap: 2 }}>
                <T style={{ fontWeight: "700" }} numberOfLines={1}>
                  {[lastDetail.data.partners[0]?.name, tr.name(lastDetail.data.service)].filter(Boolean).join(" · ")}
                </T>
                <T variant="bodyS" muted>
                  {[
                    t("home.lastVisit", { date: tr.date(lastDetail.data.startAt, { time: false }) }),
                    lastDetail.data.units ? t("booking.units", { n: lastDetail.data.units }) : t("booking.hours", { n: hoursLabel(lastDetail.data.durationMin) }),
                    lastDetail.data.partners[0]?.rating ? `${lastDetail.data.partners[0].rating} ★` : null,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </T>
              </View>
              <Btn small variant="secondary" label={t("home.rebook")} onPress={() => router.push(bookHref({ fromBooking: lastDetail.data! }))} />
            </Inline>
          </Card>
        </Section>
      ) : null}

      {weekly && catalog && catalog.plans.weeklyBps > 0 ? (
        <Pressable accessibilityRole="button" onPress={() => router.push(bookHref({ serviceId: weekly.id, frequency: "weekly" }))} style={[styles.promo, { backgroundColor: colors.sand }]}>
          <T variant="caption" style={{ color: colors.coralInk, fontWeight: "700", letterSpacing: 0.8 }}>{t("home.subscribe.kicker")}</T>
          <T variant="h3">{t("home.subscribe.title", { pct: catalog.plans.weeklyBps / 100 })}</T>
          <T variant="bodyS" style={{ color: theme.text }}>{t("home.subscribe.body")}</T>
        </Pressable>
      ) : null}
    </Page>
  );
}

function ServiceTile({ s, onPress }: { s: Service; onPress: () => void }) {
  const theme = useTheme();
  const tr = useT();
  const label = tr.name(s);
  return (
    <View style={styles.cell}>
      <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={({ pressed }) => [styles.tile, { backgroundColor: theme.surface, opacity: pressed ? 0.85 : 1 }]}>
        <View style={[styles.tileIcon, { backgroundColor: theme.primarySoft }]}>
          <T variant="h4" style={{ color: theme.primary }}>{label.slice(0, 1).toUpperCase()}</T>
        </View>
        <T variant="caption" style={{ textAlign: "center", fontWeight: "600" }} numberOfLines={2}>{label}</T>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: "row", flexWrap: "wrap", marginHorizontal: -5 },
  cell: { width: "25%", padding: 5 },
  tile: { borderRadius: 16, paddingVertical: 12, paddingHorizontal: 4, alignItems: "center", gap: 8, minHeight: 96, shadowColor: "#14201F", shadowOpacity: 0.06, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, elevation: 1 },
  tileIcon: { width: 44, height: 44, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  promo: { borderRadius: 16, padding: 18, gap: 6 },
});
