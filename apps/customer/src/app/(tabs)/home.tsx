import { useMemo, useState } from "react";
import { Image, Platform, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from "react-native";
import { router } from "expo-router";
import { LinearGradient } from "expo-linear-gradient";
import { CategoryTile, Icon, ProviderRow, SearchBar, SectionHeader, Segmented, ServiceCard, T, useAuth, useTheme } from "@petals/mobile";
import { BookingCard } from "../../components/booking";
import { TrustSection } from "../../components/Trust";
import { Btn, Card, ErrorState, Inline, LoadingBlock, Page, ServiceThumb } from "../../components/ui";
import { useCatalog } from "../../hooks/useCatalog";
import { useQuery } from "../../hooks/useQuery";
import { localHour, hoursLabel } from "../../lib/dates";
import { useT } from "../../lib/i18n";
import { bannerCleaner, cardImage, subscribeArt } from "../../lib/images";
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
  const [allServices, setAllServices] = useState(false);
  const { width: screenWidth } = useWindowDimensions();
  // 40 for the page padding, plus a margin for the scrollbar that desktop browsers add, so four tiles always fit in a row.
  const contentWidth = Math.min(screenWidth, 600) - 40 - (Platform.OS === "web" ? 16 : 0);
  const tileWidth = Math.floor((contentWidth - 30) / 4);
  const cardWidth = Math.floor((contentWidth - 12) / 2);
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

  const hour = localHour();
  const greeting = hour < 12 ? t("home.morning") : hour < 18 ? t("home.afternoon") : t("home.evening");
  const firstName = user?.name?.split(" ")[0] ?? t("home.there");
  const services = useMemo(() => (catalog?.services ?? []).filter((s) => s.category === cat), [catalog, cat]);
  const weekly = catalog?.services.find((s) => s.category === "home" && s.pricingModel === "hourly");
  const q = query.trim().toLowerCase();
  const headline = t("home.headline");
  const accent = t("home.headlineAccent");
  const headAccent = headline.endsWith(accent) ? accent : "";
  const headLead = headline.slice(0, headline.length - headAccent.length).trim();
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
      <View style={{ gap: 4 }}>
        <Inline gap={10} style={{ marginTop: 4 }}>
          <LinearGradient colors={[theme.primaryAlt, theme.primary]} style={styles.logo}>
            <Icon name="home" size={24} color="#FFFFFF" />
            <View style={styles.logoSpark}><Icon name="sparkles" size={13} color={theme.primary} /></View>
          </LinearGradient>
          <View style={{ flex: 1 }}>
            <T variant="h3" style={{ fontWeight: "800" }} numberOfLines={1}>Petals<T variant="h3" style={{ fontWeight: "800", color: theme.primary }}>Cleaning</T></T>
            <T variant="caption" muted>{t("home.tagline")}</T>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel={t("home.notifications")} onPress={() => router.push("/account/notifications")} style={[styles.bell, { backgroundColor: theme.surface }]}>
            <Icon name="notifications-outline" size={23} />
            {unread > 0 ? <View style={[styles.dot, { borderColor: theme.surface }]} /> : null}
          </Pressable>
        </Inline>
        <Pressable accessibilityRole="button" onPress={() => router.push("/addresses")} style={{ minHeight: 40, flexDirection: "row", alignItems: "center", gap: 4 }}>
          <Icon name="location" size={15} color={theme.primary} />
          <T variant="bodyS" style={{ flexShrink: 1 }} numberOfLines={1}>
            {greeting}, {firstName} · {address ? `${address.line1}${address.area ? `, ${address.area}` : ""}` : t("home.addAddress")}
          </T>
          <Icon name="chevron-down" size={15} color={theme.textMuted} />
        </Pressable>
      </View>

      <LinearGradient colors={[theme.primary, theme.primaryAlt]} start={{ x: 0, y: 0 }} end={{ x: 0.4, y: 1 }} style={styles.hero}>
        <Image source={bannerCleaner} resizeMode="cover" accessibilityIgnoresInvertColors style={[styles.heroArt, { opacity: 0.9 }]} />
        <View style={{ width: "64%" }}>
          <T variant="h2" style={{ fontWeight: "700", color: "#FFFFFF" }}>{headLead}</T>
          {headAccent ? (
            <View style={{ alignSelf: "flex-start" }}>
              <T variant="h1" style={{ fontWeight: "700", color: "#FFFFFF" }}>{headAccent}</T>
              <View style={[styles.underline, { backgroundColor: "#17C8CA" }]} />
            </View>
          ) : null}
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("home.orderNow")}
          onPress={() => {
            const first = weekly ?? services[0];
            if (first) open(first);
          }}
          style={styles.orderNow}
        >
          <T style={{ color: "#FFFFFF", fontWeight: "700", letterSpacing: 1.4, textTransform: "uppercase" }}>{t("home.orderNow")}</T>
        </Pressable>
        <View style={{ width: "74%" }}>
          <SearchBar value={query} onChangeText={setQuery} placeholder={t("home.searchShort")} />
        </View>
      </LinearGradient>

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
              <View style={{ gap: 14 }}>
                <SectionHeader title={t("home.services")} action={services.length > 4 ? t(allServices ? "home.showLess" : "home.viewAll") : undefined} onAction={() => setAllServices((v) => !v)} />
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10, rowGap: 16 }}>
                  {(allServices ? services : services.slice(0, 4)).map((s) => (
                    <CategoryTile key={s.id} icon={serviceIcon(s.slug)} label={tr.name(s)} width={tileWidth} onPress={() => open(s)} />
                  ))}
                </View>
              </View>

              <View style={{ gap: 14 }}>
                <SectionHeader title={t("home.popular")} />
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.bleed} contentContainerStyle={[styles.bleedContent, { paddingBottom: 14 }]}>
                  {services.map((s) => (
                    <ServiceCard key={s.id} width={cardWidth} title={tr.name(s)} subtitle={tr.pick(s.descriptionEn, s.descriptionEs)} icon={serviceIcon(s.slug)} image={cardImage(s.slug)} price={price(s)} onPress={() => open(s)} />
                  ))}
                </ScrollView>
              </View>
            </>
          ) : (
            <T muted>{t("home.noServices")}</T>
          )}

          {weekly && catalog.plans.weeklyBps > 0 ? (
            <Pressable accessibilityRole="button" onPress={() => router.push(bookHref({ serviceId: weekly.id, frequency: "weekly" }))}>
              <LinearGradient colors={["#0088C4", "#12B5D5"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.subscribe}>
                <View style={styles.subscribeArt}>
                  <Image source={subscribeArt} resizeMode="cover" accessibilityIgnoresInvertColors style={{ width: "100%", height: "100%" }} />
                  {/* Covers the badge in the artwork so the real discount is shown. */}
                  <View style={styles.badge}>
                    <T style={{ color: "#0088C4", fontWeight: "800", fontSize: 14, lineHeight: 16 }}>{catalog.plans.weeklyBps / 100}%</T>
                    <T style={{ color: "#0088C4", fontWeight: "800", fontSize: 11, lineHeight: 13 }}>{t("home.off")}</T>
                  </View>
                </View>
                <View style={{ width: "60%", gap: 6 }}>
                  <View style={styles.kicker}>
                    <T variant="caption" style={{ color: "#0088C4", fontWeight: "800", fontSize: 10 }}>{t("home.subscribe.kicker")}</T>
                  </View>
                  <View>
                    <T variant="h4" style={{ color: "#FFFFFF", fontWeight: "800" }}>{t("home.subscribe.line1")}</T>
                    <T variant="h4" style={{ color: "#CFFAFA", fontWeight: "800" }}>{t("home.subscribe.line2", { pct: catalog.plans.weeklyBps / 100 })}</T>
                  </View>
                  <T variant="caption" style={{ color: "#E6F4FB" }}>{t("home.subscribe.body")}</T>
                </View>
              </LinearGradient>
            </Pressable>
          ) : null}

          <Card
            onPress={() => {
              const first = weekly ?? services[0];
              if (first) open(first);
            }}
          >
            <Inline>
              <View style={[styles.resultIcon, { backgroundColor: theme.primarySoft }]}>
                <Icon name="gift-outline" size={24} color={theme.primary} />
              </View>
              <View style={{ flex: 1 }}>
                <T style={{ fontWeight: "700" }}>{t("home.promo.title")}</T>
                <T variant="bodyS" muted>{t("home.promo.body")}</T>
              </View>
              <Icon name="chevron-forward" size={18} color={theme.textMuted} />
            </Inline>
          </Card>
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

      {!q ? <TrustSection /> : null}
    </Page>
  );
}

const styles = StyleSheet.create({
  bleed: { marginHorizontal: -20 },
  bleedContent: { paddingHorizontal: 20, gap: 12 },
  resultIcon: { width: 48, height: 48, borderRadius: 16, alignItems: "center", justifyContent: "center" },
  logo: { width: 48, height: 48, borderRadius: 16, alignItems: "center", justifyContent: "center" },
  logoSpark: { position: "absolute", top: -6, left: -6 },
  orderNow: { alignSelf: "flex-start", backgroundColor: "#17C8CA", minHeight: 48, paddingHorizontal: 28, borderRadius: 999, alignItems: "center", justifyContent: "center" },
  bell: { width: 50, height: 50, borderRadius: 18, alignItems: "center", justifyContent: "center", shadowColor: "#0088C4", shadowOpacity: 0.12, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 3 },
  dot: { position: "absolute", top: 11, right: 12, width: 10, height: 10, borderRadius: 5, backgroundColor: "#EF3340", borderWidth: 1.5 },
  hero: { borderRadius: 28, padding: 18, gap: 18, minHeight: 220, justifyContent: "space-between", overflow: "hidden" },
  heroArt: { position: "absolute", right: 0, bottom: 0, height: "100%", width: "50%" },
  underline: { height: 4, borderRadius: 2, width: "88%", marginTop: 1, opacity: 0.7 },
  subscribe: { borderRadius: 24, padding: 18, minHeight: 150, justifyContent: "center", overflow: "hidden" },
  subscribeArt: { position: "absolute", right: 0, bottom: 0, width: 132, height: 109 },
  badge: { position: "absolute", right: 4, bottom: 12, width: 54, height: 54, borderRadius: 27, backgroundColor: "#17C8CA", alignItems: "center", justifyContent: "center" },
  kicker: { alignSelf: "flex-start", backgroundColor: "#FFFFFF", borderRadius: 99, paddingHorizontal: 10, height: 22, justifyContent: "center" },
});
