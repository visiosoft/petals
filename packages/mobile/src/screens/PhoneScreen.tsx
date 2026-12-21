import type { ReactNode } from "react";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { ApiRequestError } from "@petals/api-client";
import { normalizePhone } from "@petals/shared";
import { useAuth } from "../auth";
import { useLocale } from "../locale";
import { Button, ErrorBanner, Field, Screen, T, useTheme } from "../components/ui";

/** Step 1 of sign-in. Calls `onCodeSent` with the E.164 number once the SMS is on its way. */
export function PhoneScreen({ onCodeSent, brand }: { onCodeSent: (phone: string, devCode?: string) => void; brand?: ReactNode }) {
  const { api, role } = useAuth();
  const { t, err, locale, toggle } = useLocale();
  const theme = useTheme();
  const [input, setInput] = useState("");
  const [email, setEmail] = useState("");
  const [smsFailed, setSmsFailed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit() {
    const phone = normalizePhone(input);
    if (!phone) return setError(t("error.invalid_phone"));
    setBusy(true);
    setError(null);
    try {
      const res = await api.requestOtp({ phone, role, locale, ...(smsFailed && email.trim() && { email: email.trim() }) });
      onCodeSent(phone, res.devCode);
    } catch (e) {
      if (e instanceof ApiRequestError && e.code === "sms_failed") setSmsFailed(true);
      setError(err(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen footer={<Button label={t("common.continue")} onPress={submit} loading={busy} disabled={input.trim().length < 8} />}>
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
        {brand ?? <T variant="h4" style={{ color: theme.primary }}>{t("app.name")}</T>}
        <Pressable accessibilityRole="button" onPress={toggle} hitSlop={12} style={{ minHeight: 44, justifyContent: "center" }}>
          <T variant="button" style={{ color: theme.primary }}>{t("common.switchLanguage")}</T>
        </Pressable>
      </View>
      <View style={{ gap: 8, marginTop: 24 }}>
        <T variant="h2">{role === "partner" ? t("auth.phone.partnerTitle") : t("auth.phone.title")}</T>
        <T muted>{t("auth.phone.subtitle")}</T>
      </View>
      <Field
        label={t("auth.phone.label")}
        prefix="+1"
        placeholder={t("auth.phone.placeholder")}
        keyboardType="phone-pad"
        textContentType="telephoneNumber"
        autoComplete="tel"
        autoFocus
        value={input}
        onChangeText={(v) => {
          setInput(v);
          setError(null);
        }}
        onSubmitEditing={submit}
        error={error}
      />
      {smsFailed && (
        <View style={{ gap: 8, marginTop: 8 }}>
          <T muted>{t("auth.phone.emailFallbackPrompt")}</T>
          <Field
            label={t("auth.phone.emailLabel")}
            placeholder={t("auth.phone.emailPlaceholder")}
            keyboardType="email-address"
            textContentType="emailAddress"
            autoComplete="email"
            autoCapitalize="none"
            value={email}
            onChangeText={setEmail}
            onSubmitEditing={submit}
          />
        </View>
      )}
      <ErrorBanner message={error} />
    </Screen>
  );
}
