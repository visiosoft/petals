import { useMemo, useState } from "react";
import { Image, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { router } from "expo-router";
import { LinearGradient } from "expo-linear-gradient";
import { CategoryTile, GlassButton, Icon, ProviderRow, PromoBanner, SearchBar, SectionHeader, Segmented, ServiceCard, T, useAuth, useTheme } from "@petals/mobile";
import { BookingCard } from "../../components/booking";
import { Avatar, Btn, Card, ErrorState, Inline, LoadingBlock, Page, ServiceThumb } from "../../components/ui";
import { useCatalog } from "../../hooks/useCatalog";
import { useQuery } from "../../hooks/useQuery";
import { dubaiHour, hoursLabel } from "../../lib/dates";
import { useT } from "../../lib/i18n";
import { cleanerHero, homeHero, serviceImage } from "../../lib/images";
import { bookHref } from "../../lib/nav";
import { serviceIcon } from "../../lib/serviceIcon";
import type { Address, AppNotification, BookingDetail, BookingRow, Favourite, Service } from "../../lib/types";


export default function Home() {
  const { user } = useAuth();
  const theme = useTheme();
  const tr = useT();
  const { t } = tr;
  const [cat, setCat] = useState<"home" | "business">("home");
  const [query, setQuery] = useState("");
  const { catalog, error: catalogError, reload: reloadCatalog } = useCatalog();
  const addresses = useQuery<Address[]>("/v1/me/addresses");
  const upcoming = useQuery<BookingRow[]>("/v1/bookings?scope=upcoming", { live: true });
  const past = useQuery<BookingRow[]>("/v1/bookings?scope=past", { live: true });
  const notes = useQuery<AppNotification[]>("/v1/me/notifications", { live: true });
  const favourites = useQuery<Favourite[]>("/v1/me/favourites");

  const lastDone = past.data?.find((b) => b.status === "closed" || b.status === "completed");
  const lastDetail = useQuery<BookingDetail>(lastDone ? `/v1/bookings/${lastDone.id}` : null);
  const address = addresses.data?.find((a) => a.isDefault) ?? addresses.data?.[0];
  const unread = notes.data?.filter((n) => !n.readAt).length ?? 0;
  const active = upcoming.data?.find((b) => ["on_the_way", "arrived", "in_progress"].includes(b.status)) ?? upcoming.data?.find((b) => b.status === "requested" && b.paymentStatus === "unpaid");

  const hour = dubaiHour();
  const greeting = hour < 12 ? t("home.morning") : hour < 18 ? t("home.afternoon") : t("home.evening");
  const firstName = user?.name?.split(" ")[0] ?? t("home.there");
  const services = useMemo(() => (catalog?.services ?? []).filter((s) => s.category === cat), [catalog, cat]);
  const weekly = catalog?.services.find((s) => s.category === "home" && s.pricingModel === "hourly");
  const q = query.trim().toLowerCase();
  const results = useMemo(
    () => (q ? (catalog?.services ?? []).filter((s) => `${s.nameEn} ${s.nameEs} ${s.descriptionEn}`.toLowerCase().includes(q)) : []),
    [catalog, q],
  );

  const open = (s: Service) => router.push({ pathname: "/service/[id]", params: { id: s.id } });
  const price = (s: Service) => {
    const unit = tr.pick(s.unitLabelEn, s.unitLabelEs) || t("service.unit");
    return t("home.priceFrom", { price: tr.money(s.rateFils), unit: s.pricingModel === "per_unit" ? ` / ${unit}` : t("service.perHour") });
  };

  const refresh = () => {
    addresses.refresh();
    upcoming.refresh();
    past.refresh();
    notes.refresh();
    favourites.refresh();
    void reloadCatalog();
  };

  return (
    <Page edges={["top"]} onRefresh={refresh} refreshing={upcoming.refreshing} gap={22}>
      <Inline gap={12} style={{ marginTop: 4 }}>
        <Avatar name={user?.name} size={48} />
        <View style={{ flex: 1 }}>
          <T variant="bodyS" muted>{greeting}, {firstName}</T>
          <Pressable accessibilityRole="button" onPress={() => router.push("/addresses")} style={{ minHeight: 44, flexDirection: "row", alignItems: "center", gap: 4 }}>
            <Icon name="location" size={16} color={theme.accent} />
            <T style={{ fontWeight: "700", flexShrink: 1 }} numberOfLines={1}>
              {address ? `${address.line1}${address.area ? `, ${address.area}` : ""}` : t("home.addAddress")}
            </T>
            <Icon name="chevron-down" size={16} color={theme.textMuted} />
          </Pressable>
        </View>
        <GlassButton icon="notifications-outline" label={t("home.notifications")} badge={unread > 0} onPress={() => router.push("/account/notifications")} />
      </Inline>

      <T variant="h1" style={{ fontWeight: "800" }}>{t("home.headline")}</T>

      <SearchBar value={query} onChangeText={setQuery} placeholder={t("home.search")} />

      {active ? <BookingCard b={active} onPress={() => router.push({ pathname: "/booking/[id]", params: { id: active.id } })} /> : null}

      {!catalog ? (
        catalogError ? <ErrorState error={catalogError} onRetry={reloadCatalog} /> : <LoadingBlock />
      ) : q ? (
        results.length ? (
          <View style={{ gap: 12 }}>
            {results.map((s) => (
              <Card key={s.id} onPress={() => open(s)}>
                <Inline>
                  <View style={[styles.resultIcon, { backgroundColor: theme.primarySoft }]}>
                    <Icon name={serviceIcon(s.slug)} size={24} color={theme.primary} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <T style={{ fontWeight: "700" }}>{tr.name(s)}</T>
                    <T variant="bodyS" style={{ color: theme.primary, fontWeight: "700" }}>{price(s)}</T>
                  </View>
                  <Icon name="chevron-forward" size={18} color={theme.textMuted} />
                </Inline>
              </Card>
            ))}
          </View>
        ) : (
          <T muted>{t("home.noServices")}</T>
        )
      ) : (
        <>
          <PromoBanner
            title={t("home.promo.title")}
            body={t("home.promo.body")}
            cta={t("home.promo.cta")}
            art={<Image source={cleanerHero} resizeMode="contain" accessibilityIgnoresInvertColors style={{ width: 130, height: 130, marginEnd: -14, marginBottom: -26, marginTop: -10 }} />}
            onPress={() => {
              const first = weekly ?? services[0];
              if (first) open(first);
            }}
          />

          <Segmented
            options={[
              { value: "home", label: t("home.tab.home") },
              { value: "business", label: t("home.tab.business") },
            ]}
            value={cat}
            onChange={setCat}
          />

          {services.length ? (
            <>
              <View style={{ gap: 12 }}>
                <SectionHeader title={t("home.services")} />
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.bleed} contentContainerStyle={styles.bleedContent}>
                  {services.map((s) => (
                    <CategoryTile key={s.id} icon={serviceIcon(s.slug)} label={tr.name(s)} width={82} onPress={() => open(s)} />
                  ))}
                </ScrollView>
              </View>

              <View style={{ gap: 12 }}>
                <SectionHeader title={t("home.popular")} />
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.bleed} contentContainerStyle={[styles.bleedContent, { paddingBottom: 14 }]}>
                  {services.map((s) => (
                    <ServiceCard key={s.id} title={tr.name(s)} subtitle={tr.pick(s.descriptionEn, s.descriptionEs)} icon={serviceIcon(s.slug)} image={serviceImage(s.slug) ?? (s.slug === "home-cleaning" ? cleanerHero : undefined)} imageFit={s.slug === "home-cleaning" ? "contain" : "cover"} price={price(s)} onPress={() => open(s)} />
                  ))}
                </ScrollView>
              </View>
            </>
          ) : (
            <T muted>{t("home.noServices")}</T>
          )}
        </>
      )}

      {!q && lastDetail.data?.service ? (
        <View style={{ gap: 12 }}>
          <SectionHeader title={t("home.bookAgain")} />
          <Card>
            <Inline>
              <ServiceThumb slug={lastDetail.data.service.slug} icon={serviceIcon(lastDetail.data.service.slug)} size={56} />
              <View style={{ flex: 1, gap: 2 }}>
                <T style={{ fontWeight: "700" }} numberOfLines={1}>
                  {[lastDetail.data.partners[0]?.name, tr.name(lastDetail.data.service)].filter(Boolean).join(" · ")}
                </T>
                <T variant="bodyS" muted>
                  {[
                    t("home.lastVisit", { date: tr.date(lastDetail.data.startAt, { time: false }) }),
                    lastDetail.data.units ? t("booking.units", { n: lastDetail.data.units }) : t("booking.hours", { n: hoursLabel(lastDetail.data.durationMin) }),
                  ].join(" · ")}
                </T>
              </View>
              <Btn small variant="secondary" label={t("home.rebook")} onPress={() => router.push(bookHref({ fromBooking: lastDetail.data! }))} />
            </Inline>
          </Card>
        </View>
      ) : null}

      {!q && favourites.data?.length && catalog ? (
        <View style={{ gap: 12 }}>
          <SectionHeader title={t("home.recommended")} action={t("home.seeAll")} onAction={() => router.push("/account/favourites")} />
          <Card style={{ gap: 14 }}>
            {favourites.data.slice(0, 3).map((f) => {
              const svc = catalog.services.find((s) => f.skills.includes(s.slug)) ?? weekly;
              return (
                <Pressable key={f.partnerId} accessibilityRole="button" accessibilityLabel={f.name} disabled={!svc} onPress={() => svc && router.push(bookHref({ serviceId: svc.id, partnerId: f.partnerId }))} style={{ minHeight: 56, justifyContent: "center" }}>
                  <ProviderRow name={f.name} role={t("fav.jobsWithYou", { n: f.jobsWithYou })} rating={f.rating} />
                </Pressable>
              );
            })}
          </Card>
        </View>
      ) : null}

      {!q && weekly && catalog && catalog.plans.weeklyBps > 0 ? (
        <Pressable accessibilityRole="button" onPress={() => router.push(bookHref({ serviceId: weekly.id, frequency: "weekly" }))}>
          <View style={[styles.promo, { backgroundColor: theme.accentSoft }]}>
            <Image source={homeHero} resizeMode="cover" accessibilityIgnoresInvertColors style={StyleSheet.absoluteFill} />
            <LinearGradient colors={["rgba(255,255,255,0.96)", "rgba(255,255,255,0.82)", "rgba(255,255,255,0.35)"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={StyleSheet.absoluteFill} />
            <View style={{ flex: 1, gap: 4 }}>
              <T variant="caption" style={{ color: theme.accent, fontWeight: "800", letterSpacing: 0.8 }}>{t("home.subscribe.kicker")}</T>
              <T variant="h3">{t("home.subscribe.title", { pct: catalog.plans.weeklyBps / 100 })}</T>
              <T variant="bodyS">{t("home.subscribe.body")}</T>
            </View>
            <Icon name="repeat" size={36} color={theme.accent} />
          </View>
        </Pressable>
      ) : null}
    </Page>
  );
}

const styles = StyleSheet.create({
  bleed: { marginHorizontal: -20 },
  bleedContent: { paddingHorizontal: 20, gap: 12 },
  resultIcon: { width: 48, height: 48, borderRadius: 16, alignItems: "center", justifyContent: "center" },
  promo: { flexDirection: "row", alignItems: "center", gap: 12, borderRadius: 22, padding: 18, minHeight: 120, overflow: "hidden" },
});

