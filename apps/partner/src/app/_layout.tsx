import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { Platform, useColorScheme, useWindowDimensions, View } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { AuthProvider, FontGate, LocaleProvider, RealtimeProvider, ThemeProvider, darkTheme, lightTheme } from "@petals/mobile";
import { PartnerProvider } from "../lib/partner";
import { WorkProvider } from "../lib/work";

const PHONE_WIDTH = 430;

/** Partner app: follows the phone's light/dark setting (the design has a dark mode for cleaners). */
export default function RootLayout() {
  const theme = useColorScheme() === "dark" ? darkTheme : lightTheme;
  const { width } = useWindowDimensions();
  // In a wide browser window the app keeps the shape of a phone instead of stretching across it.
  const framed = Platform.OS === "web" && width > PHONE_WIDTH;
  return (
    <SafeAreaProvider>
      <ThemeProvider value={theme}>
        <FontGate background={theme.bg}>
          <LocaleProvider>
            <AuthProvider role="partner">
              <RealtimeProvider>
                <PartnerProvider>
                  <WorkProvider>
                    <View style={{ flex: 1, alignItems: "center", backgroundColor: framed ? (theme.dark ? "#050A09" : "#D5E6E0") : theme.bg }}>
                      <View style={{ flex: 1, width: "100%", maxWidth: framed ? PHONE_WIDTH : undefined, overflow: "hidden", backgroundColor: theme.bg }}>
                        <StatusBar style={theme.dark ? "light" : "dark"} />
                        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: theme.bg } }}>
                          <Stack.Screen name="index" />
                          <Stack.Screen name="(tabs)" />
                          <Stack.Screen name="offer" options={{ presentation: "fullScreenModal", animation: "slide_from_bottom", contentStyle: { backgroundColor: "#0B1413" } }} />
                          <Stack.Screen name="sos" options={{ presentation: "fullScreenModal", animation: "fade" }} />
                        </Stack>
                      </View>
                    </View>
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
