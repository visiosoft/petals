import { useEffect, useState } from "react";
import { ActivityIndicator, View } from "react-native";
import { Redirect } from "expo-router";
import { PhoneScreen, VerifyScreen, secureStorage, useAuth, useTheme } from "@petals/mobile";
import { LanguageChoice } from "../components/LanguageChoice";

/** Saved by LocaleProvider once a language is chosen. */
const LOCALE_KEY = "petals.locale";

/**
 * Entry gate: language (first launch) → phone + code → profile (new accounts) → tabs.
 */
export default function Index() {
  const { status, user } = useAuth();
  const theme = useTheme();
  const [pending, setPending] = useState<{ phone: string; devCode?: string } | null>(null);
  const [langChosen, setLangChosen] = useState<boolean | null>(null);

  useEffect(() => {
    void secureStorage.get(LOCALE_KEY).then((v) => setLangChosen(!!v));
  }, []);

  if (status === "loading" || langChosen === null) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: theme.bg }}>
        <ActivityIndicator color={theme.primary} />
      </View>
    );
  }
  if (status === "signedIn") {
    if (user && (user.isNew || !user.name)) return <Redirect href="/onboarding/profile" />;
    return <Redirect href="/home" />;
  }
  if (!langChosen) return <LanguageChoice onDone={() => setLangChosen(true)} />;
  if (pending) return <VerifyScreen phone={pending.phone} devCode={pending.devCode} onBack={() => setPending(null)} />;
  return <PhoneScreen onCodeSent={(phone, devCode) => setPending({ phone, devCode })} />;
}
