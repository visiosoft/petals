import { useState } from "react";
import { Image, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Hero, Segmented, T, round, useTheme } from "@petals/mobile";
import type { Locale } from "@petals/i18n";
import { cleanerHero } from "../lib/images";
import { useT } from "../lib/i18n";
import { RatingBadges } from "./Trust";
import { Btn } from "./ui";

/** First launch: hero-led welcome with a big headline, language choice and a full-width "Get started". */
export function LanguageChoice({ onDone }: { onDone: () => void }) {
  const theme = useTheme();
  const { setLocale, locale, t } = useT();
  const [lang, setLang] = useState<Locale>(locale);
  const pick = (l: Locale) => {
    setLang(l);
    setLocale(l);
  };
  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <Hero style={{ flex: 1, borderBottomLeftRadius: 44, borderBottomRightRadius: 44 }}>
        <SafeAreaView edges={["top"]} style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 18, padding: 24 }}>
          <Image source={cleanerHero} resizeMode="contain" accessibilityIgnoresInvertColors style={{ width: "100%", flex: 1, maxHeight: 360 }} />
          <View style={{ backgroundColor: "#FFFFFF", borderRadius: 16, paddingHorizontal: 14, paddingVertical: 10 }}>
            <Image source={require("../../assets/images/logo.png")} accessibilityLabel="Petals" resizeMode="contain" style={{ width: 250, height: 80 }} />
          </View>
        </SafeAreaView>
      </Hero>
      <SafeAreaView edges={["bottom"]} style={{ paddingHorizontal: 24, paddingTop: 24, paddingBottom: 8, gap: 16, borderTopLeftRadius: round.sheet }}>
        <T variant="display" style={{ textAlign: "center" }}>{t("welcome.title")}</T>
        <T muted style={{ textAlign: "center" }}>{t("welcome.body")}</T>
        <RatingBadges center />
        <Segmented
          options={[
            { value: "en", label: "English" },
            { value: "es", label: "Español" },
          ]}
          value={lang}
          onChange={pick}
        />
        <Btn label={t("welcome.cta")} onPress={() => { setLocale(lang); onDone(); }} />
      </SafeAreaView>
    </View>
  );
}
