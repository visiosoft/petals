import { useState } from "react";
import { ActivityIndicator, View } from "react-native";
import { PhoneScreen, SignedInPlaceholder, VerifyScreen, useAuth, useTheme } from "@petals/mobile";

/** Phase 0: sign in with phone + SMS code, then a placeholder home. Booking screens arrive in Phase 1. */
export default function Index() {
  const { status } = useAuth();
  const theme = useTheme();
  const [pending, setPending] = useState<{ phone: string; devCode?: string } | null>(null);

  if (status === "loading") {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: theme.bg }}>
        <ActivityIndicator color={theme.primary} />
      </View>
    );
  }
  if (status === "signedIn") return <SignedInPlaceholder />;
  if (pending) return <VerifyScreen phone={pending.phone} devCode={pending.devCode} onBack={() => setPending(null)} />;
  return <PhoneScreen onCodeSent={(phone, devCode) => setPending({ phone, devCode })} />;
}
