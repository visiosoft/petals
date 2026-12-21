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
export function TrustSection({ align = "center" }: { align?: "left" | "center" }) {
  const { t } = useT();
  const theme = useTheme();
  const { catalog } = useCatalog();
  const quotes = catalog?.trust?.testimonials ?? [];
  const left = align === "left";
  return (
    <View style={{ gap: 12 }}>
      {left ? null : <T variant="h2" style={{ color: theme.primary, textAlign: "center" }}>{t("trust.title")}</T>}
      <RatingBadges center={!left} />
      <View style={{ flexDirection: "row", flexWrap: "wrap", rowGap: 22, paddingVertical: 8 }}>
        {POINTS.map(([icon, key]) => (
          <View key={key} style={left ? { width: "50%", flexDirection: "row", alignItems: "flex-start", gap: 12, paddingRight: 12 } : { width: "50%", alignItems: "center", gap: 6, paddingHorizontal: 8 }}>
            <Icon name={icon} size={30} color={theme.primary} />
            <View style={{ flex: left ? 1 : undefined, gap: 2, alignItems: left ? "flex-start" : "center" }}>
              <T variant="bodyM" style={{ fontWeight: "700", color: theme.primary, textAlign: left ? "left" : "center" }}>{t(`${key}.title`)}</T>
              <T variant="caption" muted style={{ textAlign: left ? "left" : "center" }}>{t(`${key}.body`)}</T>
            </View>
          </View>
        ))}
      </View>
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
