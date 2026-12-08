import { useState } from "react";
import { Image, Pressable, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Redirect } from "expo-router";
import { Button, ErrorBanner, Loading, PhoneScreen, Screen, T, VerifyScreen, useAuth, useTheme } from "@petals/mobile";
import { HeroPhoto } from "../components/HeroPhoto";
import { PillButton } from "../components/ui";
import { usePartner } from "../lib/partner";
import { useT } from "../lib/i18n";

/** First screen before sign-in: photo hero, headline and one big button. */
function Welcome({ onStart }: { onStart: () => void }) {
  const theme = useTheme();
  const { t, toggle } = useT();
  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <HeroPhoto height={340}>
        <View style={{ alignItems: "flex-end" }}>
          <Pressable accessibilityRole="button" onPress={toggle} hitSlop={8} style={{ minHeight: 44, justifyContent: "center", paddingHorizontal: 14, borderRadius: 999, backgroundColor: theme.surface }}>
            <T variant="bodyS" style={{ color: theme.primary, fontWeight: "700" }}>{t("common.switchLanguage")}</T>
          </Pressable>
        </View>
      </HeroPhoto>
      <View style={{ flex: 1, padding: 24, gap: 12, justifyContent: "space-between" }}>
        <View style={{ gap: 10, paddingTop: 8 }}>
          {/* The logo is dark ink, so it sits on white in either theme. */}
          <View style={{ alignSelf: "flex-start", backgroundColor: "#FFFFFF", borderRadius: 14, paddingHorizontal: 12, paddingVertical: 8 }}>
            <Image source={require("../../assets/images/logo.png")} accessibilityLabel="Petals" resizeMode="contain" style={{ width: 210, height: 67 }} />
          </View>
          <T variant="display" style={{ fontWeight: "800" }}>{t("welcome.title")}</T>
          <T variant="bodyL" muted>{t("welcome.body")}</T>
        </View>
        <SafeAreaView edges={["bottom"]}>
          <PillButton label={t("welcome.cta")} icon="arrow-forward" onPress={onStart} />
        </SafeAreaView>
      </View>
    </View>
  );
}

/** Sign-in, then routes by application status (sign-up, review, or the main app). */
export default function Index() {
  const { status, signOut } = useAuth();
  const { me, error, refresh } = usePartner();
  const theme = useTheme();
  const { t, err } = useT();
  const [started, setStarted] = useState(false);
  const [pending, setPending] = useState<{ phone: string; devCode?: string } | null>(null);

  if (status === "loading") {
    return (
      <View style={{ flex: 1, backgroundColor: theme.bg }}>
        <Loading />
      </View>
    );
  }
  if (status === "signedOut") {
    if (!started && !pending) return <Welcome onStart={() => setStarted(true)} />;
    if (pending) return <VerifyScreen phone={pending.phone} devCode={pending.devCode} onBack={() => setPending(null)} />;
    return <PhoneScreen onCodeSent={(phone, devCode) => setPending({ phone, devCode })} />;
  }

  if (!me) {
    if (error) {
      return (
        <Screen>
          <View style={{ marginTop: 80, gap: 12 }}>
            <ErrorBanner message={err(error)} />
            <Button label={t("common.retry")} onPress={() => void refresh()} />
            <Button variant="ghost" label={t("profile.signOut")} onPress={() => void signOut()} />
          </View>
        </Screen>
      );
    }
    return (
      <View style={{ flex: 1, backgroundColor: theme.bg }}>
        <Loading />
      </View>
    );
  }

  switch (me.applicationStatus) {
    case "approved":
      return <Redirect href="/home" />;
    case "draft":
      return <Redirect href="/signup" />;
    default:
      return <Redirect href="/review" />;
  }
}
