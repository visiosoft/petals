import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useColorScheme } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { AuthProvider, FontGate, LocaleProvider, RealtimeProvider, ThemeProvider, darkTheme, lightTheme } from "@petals/mobile";
import { PartnerProvider } from "../lib/partner";
import { WorkProvider } from "../lib/work";

/** Partner app: follows the phone's light/dark setting (the design has a dark mode for cleaners). */
export default function RootLayout() {
  const theme = useColorScheme() === "dark" ? darkTheme : lightTheme;
  return (
    <SafeAreaProvider>
      <ThemeProvider value={theme}>
        <FontGate background={theme.bg}>
          <LocaleProvider>
            <AuthProvider role="partner">
              <RealtimeProvider>
                <PartnerProvider>
                  <WorkProvider>
                    <StatusBar style={theme.dark ? "light" : "dark"} />
                    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: theme.bg } }}>
                      <Stack.Screen name="index" />
                      <Stack.Screen name="(tabs)" />
                      <Stack.Screen name="offer" options={{ presentation: "fullScreenModal", animation: "slide_from_bottom", contentStyle: { backgroundColor: "#0E0D1C" } }} />
                      <Stack.Screen name="sos" options={{ presentation: "fullScreenModal", animation: "fade" }} />
                    </Stack>
                  </WorkProvider>
                </PartnerProvider>
              </RealtimeProvider>
            </AuthProvider>
          </LocaleProvider>
        </FontGate>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
