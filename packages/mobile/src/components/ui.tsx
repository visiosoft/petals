import { createContext, useContext, type ReactNode } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputProps,
  type TextProps,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { lightTheme, radius, textStyle, touchTarget, type Theme } from "../theme";
import { withFont } from "../fonts";
import type { TypeStyle } from "@petals/tokens";

const ThemeContext = createContext<Theme>(lightTheme);
export const ThemeProvider = ThemeContext.Provider;
export const useTheme = () => useContext(ThemeContext);

/** Full-screen page: safe areas and keyboard handling. */
export function Screen({ children, footer }: { children: ReactNode; footer?: ReactNode }) {
  const theme = useTheme();
  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: theme.bg }]} edges={["top", "bottom"]}>
      <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView contentContainerStyle={[styles.body, styles.column]} keyboardShouldPersistTaps="handled">
          {children}
        </ScrollView>
        {footer && <View style={[styles.footer, styles.column]}>{footer}</View>}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

export function T({ variant = "bodyM", muted, style, ...rest }: TextProps & { variant?: TypeStyle; muted?: boolean }) {
  const theme = useTheme();
  return (
    <Text
      {...rest}
      maxFontSizeMultiplier={2}
      style={withFont([textStyle(variant), { color: muted ? theme.textMuted : theme.text }, style])}
    />
  );
}

export function Button({
  label,
  onPress,
  variant = "primary",
  loading,
  disabled,
}: {
  label: string;
  onPress: () => void;
  variant?: "primary" | "ghost";
  loading?: boolean;
  disabled?: boolean;
}) {
  const theme = useTheme();
  const primary = variant === "primary";
  const inactive = disabled || loading;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!inactive, busy: !!loading }}
      onPress={onPress}
      disabled={inactive}
      style={({ pressed }) => [
        styles.button,
        primary ? { backgroundColor: theme.cta } : { backgroundColor: "transparent" },
        { opacity: inactive ? 0.5 : pressed ? 0.85 : 1 },
      ]}
    >
      {loading ? (
        <ActivityIndicator color={primary ? theme.onCta : theme.primary} />
      ) : (
        <Text style={withFont([textStyle("button"), { color: primary ? theme.onCta : theme.primary, textTransform: "uppercase", letterSpacing: 1.2, fontWeight: "700" }])}>{label}</Text>
      )}
    </Pressable>
  );
}

export function Field({ label, hideLabel, error, prefix, ...input }: TextInputProps & { label: string; hideLabel?: boolean; error?: string | null; prefix?: string }) {
  const theme = useTheme();
  return (
    <View style={styles.fieldWrap}>
      {hideLabel ? null : <T variant="bodyS" style={{ fontWeight: "600" }}>{label}</T>}
      <View style={[styles.field, { borderColor: error ? theme.errorText : theme.border, backgroundColor: theme.surface }]}>
        {prefix && <Text style={withFont([textStyle("bodyL"), { color: theme.textMuted }])}>{prefix}</Text>}
        <TextInput
          placeholderTextColor={theme.textMuted}
          selectionColor={theme.primary}
          maxFontSizeMultiplier={2}
          accessibilityLabel={label}
          {...input}
          style={withFont([textStyle("bodyL"), styles.input, { color: theme.text }, input.style])}
        />
      </View>
    </View>
  );
}

export function ErrorBanner({ message }: { message: string | null }) {
  const theme = useTheme();
  if (!message) return null;
  return (
    <View accessibilityRole="alert" style={[styles.banner, { backgroundColor: theme.errorBg }]}>
      <T variant="bodyS" style={{ color: theme.errorText, fontWeight: "600" }}>{message}</T>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  column: { width: "100%", maxWidth: 520, alignSelf: "center" },
  body: { padding: 20, gap: 16, flexGrow: 1 },
  footer: { paddingHorizontal: 20, paddingBottom: 12, gap: 8 },
  button: { minHeight: 52, borderRadius: radius.pill, alignItems: "center", justifyContent: "center", paddingHorizontal: 22 },
  fieldWrap: { gap: 6 },
  field: { minHeight: touchTarget + 4, borderWidth: 1.5, borderRadius: radius.input, paddingHorizontal: 14, flexDirection: "row", alignItems: "center", gap: 10 },
  input: { flex: 1, paddingVertical: 12 },
  banner: { borderRadius: 12, paddingHorizontal: 14, paddingVertical: 10 },
});
