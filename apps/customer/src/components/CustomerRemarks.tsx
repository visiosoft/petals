import FontAwesome from "@expo/vector-icons/FontAwesome";
import { Linking, Pressable, View } from "react-native";
import { T, useTheme } from "@petals/mobile";
import { useCatalog } from "../hooks/useCatalog";

const STAR = "#F5A623";

/** Five stars, with halves, for a rating out of 5. */
function Stars({ rating, size }: { rating: number; size: number }) {
  return (
    <View style={{ flexDirection: "row", gap: 4 }}>
      {[1, 2, 3, 4, 5].map((n) => (
        <FontAwesome key={n} name={rating >= n - 0.25 ? "star" : rating >= n - 0.75 ? "star-half-o" : "star-o"} size={size} color={STAR} />
      ))}
    </View>
  );
}

/**
 * The Google rating and customers' own words, as typed into the admin panel.
 * Until there is a real rating the stars stay empty.
 */
export function CustomerRemarks({ es, wide }: { es: boolean; wide: boolean }) {
  const theme = useTheme();
  const { catalog } = useCatalog();
  const google = catalog?.trust?.google;
  const quotes = catalog?.trust?.testimonials ?? [];
  const url = google?.url;
  return (
    <View style={{ backgroundColor: "#FFFFFF" }}>
      <View style={{ width: "100%", maxWidth: 1160, alignSelf: "center", paddingHorizontal: 20, paddingVertical: wide ? 80 : 48, gap: 28, alignItems: "center" }}>
        <View style={{ gap: 10, alignItems: "center" }}>
          <T variant="bodyM" style={{ color: theme.cta, fontWeight: "500" }}>— {es ? "Opiniones" : "Reviews"} —</T>
          <T variant="h1" style={{ color: theme.primary, fontSize: wide ? 38 : 30, lineHeight: wide ? 48 : 38, textAlign: "center" }}>{es ? "Lo que dicen nuestros clientes" : "What our customers say"}</T>
        </View>
        {/* Without a rating: empty stars and a dash, never a made-up number. */}
        <Pressable accessibilityRole={url ? "link" : undefined} disabled={!url} onPress={() => url && void Linking.openURL(url)} style={{ alignItems: "center", gap: 8 }}>
          <Stars rating={google?.rating ?? 0} size={22} />
          <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "center", alignItems: "center", gap: 8 }}>
            <T variant="bodyL" style={{ color: theme.primary, fontWeight: "700" }}>{google ? google.rating.toFixed(1) : "–"} / 5 –</T>
            <FontAwesome name="google" size={20} color="#4285F4" />
            <T variant="bodyL" style={{ color: theme.primary, fontWeight: "700" }}>{es ? "Reseñas de Google" : "Google Reviews"}</T>
            {google ? <T variant="bodyS" muted>({google.count})</T> : null}
          </View>
        </Pressable>
        {quotes.length ? (
          <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 24, alignSelf: "stretch" }}>
            {quotes.map((q, i) => (
              <View key={i} style={{ width: wide ? "31.5%" : "100%", gap: 14, padding: 26, borderRadius: 6, backgroundColor: "#FFFFFF", borderTopWidth: 4, borderTopColor: theme.cta }}>
                <FontAwesome name="quote-left" size={22} color={theme.cta} />
                <T variant="bodyM" style={{ color: theme.textMuted, flexGrow: 1 }}>{q.text}</T>
                <T variant="bodyM" style={{ color: theme.primary, fontWeight: "700" }}>{[q.name, q.area].filter(Boolean).join(" · ")}</T>
              </View>
            ))}
          </View>
        ) : null}
      </View>
    </View>
  );
}
