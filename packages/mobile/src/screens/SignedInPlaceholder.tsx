import { View } from "react-native";
import { formatPhone } from "@petals/shared";
import { useAuth } from "../auth";
import { useLocale } from "../locale";
import { Button, Screen, T, useTheme } from "../components/ui";

/** Phase 0 home screen: proves sign-in, language and session restore work end to end. */
export function SignedInPlaceholder() {
  const { user, role, signOut } = useAuth();
  const { t, toggle } = useLocale();
  const theme = useTheme();
  const pending = role === "partner" && user?.status === "pending";

  return (
    <Screen
      footer={
        <>
          <Button variant="ghost" label={t("common.switchLanguage")} onPress={toggle} />
          <Button label={t("common.signOut")} onPress={() => void signOut()} />
        </>
      }
    >
      <View style={{ gap: 8, marginTop: 56 }}>
        <T variant="h1">{t("home.welcome", { name: user?.name ? `, ${user.name}` : "" })}</T>
        <T muted>{user?.phone ? formatPhone(user.phone) : ""}</T>
      </View>
      <View style={{ backgroundColor: pending ? theme.raised : theme.primarySoft, borderRadius: 16, padding: 16 }}>
        <T>{pending ? t("home.partner.pending") : role === "partner" ? t("home.partner.placeholder") : t("home.customer.placeholder")}</T>
      </View>
    </Screen>
  );
}
