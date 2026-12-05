import { Linking, Pressable, ScrollView, View } from "react-native";
import { Icon, T, useTheme, type IconName } from "@petals/mobile";
import { useCatalog } from "../hooks/useCatalog";
import { useT } from "../lib/i18n";
import { Card } from "./ui";

const STAR = "#F5A623";

// Each of these is something the app and the booking flow actually do. Don't add claims that aren't.
const POINTS = [
  ["shield-checkmark-outline", "trust.id"],
  ["camera-outline", "trust.photos"],
  ["navigate-outline", "trust.live"],
  ["pricetag-outline", "trust.price"],
] as const satisfies readonly (readonly [IconName, string])[];

/** The Google rating and our own, each only when there is a real figure to show. */
export function RatingBadges({ center }: { center?: boolean }) {
  const { t } = useT();
  const theme = useTheme();
  const { catalog } = useCatalog();
  const google = catalog?.trust?.google;
  const own = catalog?.trust?.customers;
  if (!google && !own) return null;
  const badge = (key: string, rating: number, label: string, url?: string | null) => (
    <Pressable
      key={key}
      accessibilityRole={url ? "link" : undefined}
      accessibilityLabel={`${rating.toFixed(1)} ${label}`}
      disabled={!url}
      onPress={() => url && void Linking.openURL(url)}
      style={{ flexDirection: "row", alignItems: "center", gap: 6, minHeight: 40, paddingHorizontal: 14, borderRadius: 999, backgroundColor: theme.surface, borderWidth: 1, borderColor: theme.border }}
    >
      <Icon name="star" size={16} color={STAR} />
      <T variant="bodyS" style={{ fontWeight: "800" }}>{rating.toFixed(1)}</T>
      <T variant="caption" muted>{label}</T>
      {url ? <Icon name="open-outline" size={13} color={theme.textMuted} /> : null}
    </Pressable>
  );
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, justifyContent: center ? "center" : "flex-start" }}>
      {google ? badge("google", google.rating, t("trust.google", { n: google.count }), google.url) : null}
      {own ? badge("own", own.rating, t("trust.customers", { n: own.count })) : null}
    </View>
  );
}

/** "Why book with Petals": ratings, what every booking includes, and customer quotes. */
export function TrustSection() {
  const { t } = useT();
  const theme = useTheme();
  const { catalog } = useCatalog();
  const quotes = catalog?.trust?.testimonials ?? [];
  return (
    <View style={{ gap: 12 }}>
      <T variant="h3" style={{ fontWeight: "800" }}>{t("trust.title")}</T>
      <RatingBadges />
      <Card style={{ gap: 14 }}>
        {POINTS.map(([icon, key]) => (
          <View key={key} style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
            <View style={{ width: 40, height: 40, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: theme.primarySoft }}>
              <Icon name={icon} size={20} color={theme.primary} />
            </View>
            <View style={{ flex: 1 }}>
              <T variant="bodyS" style={{ fontWeight: "800" }}>{t(`${key}.title`)}</T>
              <T variant="caption" muted>{t(`${key}.body`)}</T>
            </View>
          </View>
        ))}
      </Card>
      {quotes.length ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12, paddingBottom: 8 }}>
          {quotes.map((q, i) => (
            <Card key={i} style={{ width: 260, gap: 10 }}>
              <T variant="bodyS">“{q.text}”</T>
              <T variant="caption" muted style={{ fontWeight: "700" }}>{[q.name, q.area].filter(Boolean).join(" · ")}</T>
            </Card>
          ))}
        </ScrollView>
      ) : null}
    </View>
  );
}
