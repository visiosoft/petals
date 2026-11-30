import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useColorScheme } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { AuthProvider, LocaleProvider, ThemeProvider, darkTheme, lightTheme } from "@petals/mobile";

/** Partner app: follows the phone's light/dark setting (the design has a dark mode for cleaners). */
export default function RootLayout() {
  const theme = useColorScheme() === "dark" ? darkTheme : lightTheme;
  return (
    <SafeAreaProvider>
      <ThemeProvider value={theme}>
        <LocaleProvider>
          <AuthProvider role="partner">
            <StatusBar style={theme.dark ? "light" : "dark"} />
            <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: theme.bg } }} />
          </AuthProvider>
        </LocaleProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
