import { View } from "react-native";
import { T, useTheme } from "@petals/mobile";
import type { Locale } from "@petals/i18n";
import { useT } from "../lib/i18n";
import { Btn, Page, colors } from "./ui";

/** First launch: splash + language (design CustOnboarding 1). English ⇄ Español only. */
export function LanguageChoice({ onDone }: { onDone: () => void }) {
  const theme = useTheme();
  const { setLocale, t } = useT();
  const choose = (l: Locale) => {
    setLocale(l);
    onDone();
  };
  return (
    <Page>
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 16, paddingVertical: 48 }}>
        <View style={{ width: 96, height: 96, borderRadius: 28, backgroundColor: colors.sand, alignItems: "center", justifyContent: "center" }}>
          <T style={{ fontSize: 44, lineHeight: 52, color: theme.primary, fontWeight: "800" }}>P</T>
        </View>
        <T variant="h1" style={{ color: theme.primary, textAlign: "center" }}>Petals Cleaning</T>
        <T muted style={{ textAlign: "center" }}>{t("lang.choose")}</T>
      </View>
      <View style={{ gap: 12 }}>
        <Btn label="English" onPress={() => choose("en")} />
        <Btn label="Español" variant="secondary" onPress={() => choose("es")} />
      </View>
    </Page>
  );
}
