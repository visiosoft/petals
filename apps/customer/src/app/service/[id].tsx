import { Image, ScrollView, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { router, useLocalSearchParams } from "expo-router";
import { GlassButton, Hero, Icon, StickyCTA, T, round, useTheme } from "@petals/mobile";
import { SafeAreaView } from "react-native-safe-area-context";
import { Card, ErrorState, Inline, LoadingBlock, Page, SoftIcon } from "../../components/ui";
import { useCatalog } from "../../hooks/useCatalog";
import { cleanerHero, serviceImage } from "../../lib/images";
import { useT } from "../../lib/i18n";
import { bookHref } from "../../lib/nav";
import { serviceIcon } from "../../lib/serviceIcon";

/** Service detail: hero (swap the icon block for a photo later), services included, about, then a sticky "From AED X · Book now". */
export default function ServiceDetail() {
  const { id, businessId, siteId } = useLocalSearchParams<{ id: string; businessId?: string; siteId?: string }>();
  const theme = useTheme();
  const tr = useT();
  const { t } = tr;
  const { catalog, service, error, reload } = useCatalog();
  const s = service(id);
  const goBack = () => (router.canGoBack() ? router.back() : router.replace("/"));

  if (!catalog) return <Page onBack>{error ? <ErrorState error={error} onRetry={reload} /> : <LoadingBlock />}</Page>;
  if (!s) return <Page onBack><T>{t("service.notFound")}</T></Page>;

  const perUnit = s.pricingModel === "per_unit";
  const unit = tr.pick(s.unitLabelEn, s.unitLabelEs) || t("service.unit");
  const description = tr.pick(s.descriptionEn, s.descriptionEs);
  const photo = serviceImage(s.slug) ?? null;
  const rooms = s.checklist.map((r) => r.room);
  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <ScrollView contentContainerStyle={{ paddingBottom: 24 }} showsVerticalScrollIndicator={false}>
        {photo ? (
          <View style={{ height: 340, borderBottomLeftRadius: 40, borderBottomRightRadius: 40, overflow: "hidden", backgroundColor: theme.primarySoft }}>
            <Image source={photo} resizeMode="cover" accessibilityIgnoresInvertColors style={{ position: "absolute", width: "100%", height: "100%" }} />
            <LinearGradient colors={["rgba(20,16,50,0.55)", "rgba(20,16,50,0)"]} style={{ position: "absolute", left: 0, right: 0, top: 0, height: 130 }} />
            <LinearGradient colors={["rgba(20,16,50,0)", "rgba(20,16,50,0.78)"]} style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 170 }} />
            <SafeAreaView edges={["top"]} style={{ flex: 1, padding: 20, justifyContent: "space-between" }}>
              <Inline style={{ justifyContent: "space-between" }}>
                <GlassButton icon="chevron-back" label={t("common.back")} onPress={goBack} />
                <GlassButton icon="notifications-outline" label={t("home.notifications")} onPress={() => router.push("/account/notifications")} />
              </Inline>
              <T variant="h1" style={{ color: "#fff", fontWeight: "800" }}>{tr.name(s)}</T>
            </SafeAreaView>
          </View>
        ) : (
        <Hero style={{ borderBottomLeftRadius: 40, borderBottomRightRadius: 40 }}>
            <SafeAreaView edges={["top"]} style={{ padding: 20, paddingBottom: 28, gap: 18 }}>
              <Inline style={{ justifyContent: "space-between" }}>
                <GlassButton icon="chevron-back" label={t("common.back")} onPress={goBack} />
                <GlassButton icon="notifications-outline" label={t("home.notifications")} onPress={() => router.push("/account/notifications")} />
              </Inline>
              {/* Real photo for cleaning services; other services keep the icon until we have photos. */}
              <View style={{ alignItems: "center", paddingVertical: 8 }}>
                {/home|deep|house|regular/i.test(s.slug) ? (
                  <Image source={cleanerHero} resizeMode="contain" accessibilityIgnoresInvertColors style={{ width: 240, height: 240 }} />
                ) : (
                  <View style={{ width: 132, height: 132, borderRadius: 66, backgroundColor: theme.surface, alignItems: "center", justifyContent: "center", shadowColor: "#1B1740", shadowOpacity: 0.12, shadowRadius: 20, shadowOffset: { width: 0, height: 8 }, elevation: 5 }}>
                    <Icon name={serviceIcon(s.slug)} size={64} color={theme.primary} />
                  </View>
                )}
              </View>
            </SafeAreaView>
          </Hero>
        )}

        <View style={{ padding: 20, gap: 22 }}>
          <View style={{ gap: 8 }}>
            {photo ? null : <T variant="h1" style={{ fontWeight: "800" }}>{tr.name(s)}</T>}
            <Inline gap={14} style={{ flexWrap: "wrap" }}>
              <Inline gap={5}>
                <Icon name="time-outline" size={16} color={theme.textMuted} />
                <T variant="bodyS" muted>
                  {perUnit ? t("service.perUnitDuration", { min: s.minutesPerUnit ?? 60 }) : t("service.hoursRange", { min: s.minHours, max: s.maxHours })}
                </T>
              </Inline>
              <Inline gap={5}>
                <Icon name="shield-checkmark" size={16} color={theme.primary} />
                <T variant="bodyS" style={{ color: theme.primary, fontWeight: "700" }}>{t("service.trust")}</T>
              </Inline>
            </Inline>
          </View>

          {rooms.length ? (
            <View style={{ gap: 10 }}>
              <T variant="h4">{t("service.includes")}</T>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                {rooms.map((r) => (
                  <View key={r} style={{ minHeight: 40, paddingHorizontal: 16, borderRadius: round.chip, backgroundColor: theme.primarySoft, justifyContent: "center" }}>
                    <T variant="bodyS" style={{ color: theme.primary, fontWeight: "700" }}>{r}</T>
                  </View>
                ))}
              </View>
            </View>
          ) : null}

          {description ? (
            <View style={{ gap: 8 }}>
              <T variant="h4">{t("service.about")}</T>
              <T muted style={{ lineHeight: 22 }}>{description}</T>
            </View>
          ) : null}

          {s.checklist.length ? (
            <Card style={{ gap: 12 }}>
              <T variant="h4">{t("service.included")}</T>
              {s.checklist.map((r) => (
                <Inline key={r.room} gap={10} style={{ alignItems: "flex-start" }}>
                  <SoftIcon name="checkmark" size={28} />
                  <T style={{ flex: 1 }}>
                    <T style={{ fontWeight: "700" }}>{r.room}: </T>
                    {r.tasks.join(", ")}
                  </T>
                </Inline>
              ))}
            </Card>
          ) : null}

          {s.addons.length ? (
            <Card style={{ gap: 12 }}>
              <T variant="h4">{t("service.extras")}</T>
              {s.addons.map((a) => (
                <Inline key={a.id} gap={12} style={{ justifyContent: "space-between" }}>
                  <T style={{ flex: 1 }}>{tr.name(a)}</T>
                  <T style={{ fontWeight: "700", color: theme.primary }}>+{tr.money(a.priceFils)}</T>
                </Inline>
              ))}
            </Card>
          ) : null}
          {!perUnit && s.suppliesPerHourFils > 0 ? <T variant="bodyS" muted>{t("service.suppliesNote", { price: tr.money(s.suppliesPerHourFils) })}</T> : null}
        </View>
      </ScrollView>
      <StickyCTA
        totalLabel={t("service.from")}
        total={`${tr.money(s.rateFils)}${perUnit ? ` / ${unit}` : t("service.perHour")}`}
        label={t("service.bookNow")}
        onPress={() => router.push(bookHref({ serviceId: s.id, businessId, siteId }))}
      />
    </View>
  );
}
