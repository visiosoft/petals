import { useEffect } from "react";
import { Stack, router, useSegments } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";
import * as Notifications from "expo-notifications";
import { AuthProvider, FontGate, LocaleProvider, RealtimeProvider, ThemeProvider, customerTheme, useAuth } from "@petals/mobile";
import { useCaptureInvite } from "../lib/invite";
import { registerPushToken, setupForegroundNotifications } from "../lib/push";

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <ThemeProvider value={customerTheme}>
        <FontGate background={customerTheme.bg} design="site">
          <LocaleProvider>
            <AuthProvider role="customer">
              <RealtimeProvider>
                <Shell />
              </RealtimeProvider>
            </AuthProvider>
          </LocaleProvider>
        </FontGate>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

function Shell() {
  const { status, api } = useAuth();
  const segments = useSegments() as string[];
  useCaptureInvite();

  // Signed out anywhere (sign-out, expired session) → back to the sign-in gate.
  useEffect(() => {
    // The website's booking and tracking pages are open to everyone.
    const open = segments[0] === "reserve" || segments[0] === "track";
    if (status === "signedOut" && segments.length > 0 && !open) router.replace("/");
  }, [status, segments]);

  useEffect(() => {
    setupForegroundNotifications();
  }, []);

  useEffect(() => {
    if (status === "signedIn") void registerPushToken(api);
  }, [status, api]);

  // Tapping a push opens the booking or issue it is about.
  useEffect(() => {
    if (status !== "signedIn") return;
    try {
      const sub = Notifications.addNotificationResponseReceivedListener((r) => {
        const data = (r.notification.request.content.data ?? {}) as { bookingId?: string; issueId?: string };
        if (data.bookingId) router.push({ pathname: "/booking/[id]", params: { id: data.bookingId } });
        else if (data.issueId) router.push({ pathname: "/issues/[id]", params: { id: data.issueId } });
      });
      return () => sub.remove();
    } catch {
      return undefined;
    }
  }, [status]);

  return (
    <>
      <StatusBar style="dark" />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: customerTheme.bg } }}>
        <Stack.Screen name="(tabs)" options={{ animation: "fade" }} />
      </Stack>
    </>
  );
}
