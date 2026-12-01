import { View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { Card, T, useTheme } from "@petals/mobile";
import { Btn, ErrorState, Inline, LoadingBlock, Page, colors } from "../../components/ui";
import { useCatalog } from "../../hooks/useCatalog";
import { useT } from "../../lib/i18n";
import { bookHref } from "../../lib/nav";

/** Design BookingFlow 1: service detail with what's included and "From AED 45/hr". */
export default function ServiceDetail() {
  const { id, businessId, siteId } = useLocalSearchParams<{ id: string; businessId?: string; siteId?: string }>();
  const theme = useTheme();
  const tr = useT();
  const { t } = tr;
  const { catalog, service, error, reload } = useCatalog();
  const s = service(id);

  if (!catalog) return <Page onBack>{error ? <ErrorState error={error} onRetry={reload} /> : <LoadingBlock />}</Page>;
  if (!s) return <Page onBack><T>{t("service.notFound")}</T></Page>;

  const perUnit = s.pricingModel === "per_unit";
  const unit = tr.pick(s.unitLabelEn, s.unitLabelEs) || t("service.unit");
  return (
    <Page
      onBack
      title=""
      footer={
        <Inline gap={16}>
          <View>
            <T variant="bodyS" muted>{t("service.from")}</T>
            <T variant="h3">
              {tr.money(s.rateFils)}
              <T variant="bodyS" muted>{perUnit ? ` / ${unit}` : t("service.perHour")}</T>
            </T>
          </View>
          <Btn flex label={t("service.book")} onPress={() => router.push(bookHref({ serviceId: s.id, businessId, siteId }))} />
        </Inline>
      }
    >
      <View style={{ height: 160, borderRadius: 24, backgroundColor: colors.sand, alignItems: "center", justifyContent: "center" }}>
        <T style={{ fontSize: 56, lineHeight: 64, color: theme.primary, fontWeight: "800" }}>{tr.name(s).slice(0, 1)}</T>
      </View>
      <View style={{ gap: 6 }}>
        <T variant="h1">{tr.name(s)}</T>
        <T muted>
          {perUnit
            ? t("service.perUnitDuration", { min: s.minutesPerUnit ?? 60 })
            : t("service.hoursRange", { min: s.minHours, max: s.maxHours })}
        </T>
      </View>
      {tr.pick(s.descriptionEn, s.descriptionEs) ? <T style={{ lineHeight: 22 }}>{tr.pick(s.descriptionEn, s.descriptionEs)}</T> : null}
      {s.checklist.length ? (
        <Card>
          <T variant="h4">{t("service.included")}</T>
          {s.checklist.map((r) => (
            <View key={r.room} style={{ flexDirection: "row", gap: 10 }}>
              <T style={{ color: theme.primary, fontWeight: "800" }}>✓</T>
              <T style={{ flex: 1 }}>
                <T style={{ fontWeight: "700" }}>{r.room}: </T>
                {r.tasks.join(", ")}
              </T>
            </View>
          ))}
        </Card>
      ) : null}
      {s.addons.length ? (
        <Card>
          <T variant="h4">{t("service.extras")}</T>
          {s.addons.map((a) => (
            <View key={a.id} style={{ flexDirection: "row", justifyContent: "space-between", gap: 12 }}>
              <T style={{ flex: 1 }}>{tr.name(a)}</T>
              <T style={{ fontWeight: "700" }}>+{tr.money(a.priceFils)}</T>
            </View>
          ))}
        </Card>
      ) : null}
      {!perUnit && s.suppliesPerHourFils > 0 ? <T variant="bodyS" muted>{t("service.suppliesNote", { price: tr.money(s.suppliesPerHourFils) })}</T> : null}
    </Page>
  );
}
