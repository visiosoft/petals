import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { AuthProvider, LocaleProvider, ThemeProvider, lightTheme } from "@petals/mobile";

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <ThemeProvider value={lightTheme}>
        <LocaleProvider>
          <AuthProvider role="customer">
            <StatusBar style="dark" />
            <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: lightTheme.bg } }} />
          </AuthProvider>
        </LocaleProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
