import { useState } from "react";
import { View } from "react-native";
import { Redirect } from "expo-router";
import { Button, ErrorBanner, Loading, PhoneScreen, Screen, VerifyScreen, useAuth, useTheme } from "@petals/mobile";
import { usePartner } from "../lib/partner";
import { useT } from "../lib/i18n";

/** Sign-in, then routes by application status (sign-up, review, or the main app). */
export default function Index() {
  const { status, signOut } = useAuth();
  const { me, error, refresh } = usePartner();
  const theme = useTheme();
  const { t, err } = useT();
  const [pending, setPending] = useState<{ phone: string; devCode?: string } | null>(null);

  if (status === "loading") {
    return (
      <View style={{ flex: 1, backgroundColor: theme.bg }}>
        <Loading />
      </View>
    );
  }
  if (status === "signedOut") {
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
