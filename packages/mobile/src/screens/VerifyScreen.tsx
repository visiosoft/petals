import { useEffect, useRef, useState } from "react";
import { Pressable, View } from "react-native";
import { formatPhone } from "@petals/shared";
import { useAuth } from "../auth";
import { useLocale } from "../locale";
import { Button, ErrorBanner, Field, Screen, T, useTheme } from "../components/ui";

const RESEND_SECONDS = 60;

/** Step 2 of sign-in: the 6-digit code. In development the code is pre-filled from the server. */
export function VerifyScreen({ phone, devCode, onBack }: { phone: string; devCode?: string; onBack: () => void }) {
  const { api, role, completeSignIn } = useAuth();
  const { t, err, locale } = useLocale();
  const theme = useTheme();
  const [code, setCode] = useState(devCode ?? "");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useState(RESEND_SECONDS);
  const submitted = useRef<string | null>(null);

  useEffect(() => {
    if (wait <= 0) return;
    const id = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(id);
  }, [wait]);

  async function verify(value = code) {
    if (value.length !== 6 || submitted.current === value) return;
    submitted.current = value;
    setBusy(true);
    setError(null);
    try {
      await completeSignIn(await api.verifyOtp({ phone, role, code: value, locale }));
    } catch (e) {
      setError(err(e));
      setCode("");
      submitted.current = null;
    } finally {
      setBusy(false);
    }
  }

  async function resend() {
    setError(null);
    try {
      const res = await api.requestOtp({ phone, role, locale });
      setWait(res.resendInSeconds);
      if (res.devCode) setCode(res.devCode);
    } catch (e) {
      setError(err(e));
    }
  }

  return (
    <Screen
      footer={
        <>
          <Button label={t("auth.otp.verify")} onPress={() => verify()} loading={busy} disabled={code.length !== 6} />
          <Button variant="ghost" label={t("auth.otp.changeNumber")} onPress={onBack} />
        </>
      }
    >
      <View style={{ gap: 8, marginTop: 56 }}>
        <T variant="h2">{t("auth.otp.title")}</T>
        <T muted>{t("auth.otp.subtitle", { phone: formatPhone(phone) })}</T>
      </View>
      <Field
        label={t("auth.otp.label")}
        value={code}
        onChangeText={(v) => {
          const digits = v.replace(/\D/g, "").slice(0, 6);
          setCode(digits);
          setError(null);
          if (digits.length === 6) void verify(digits); // auto-submit; paste fills all six
        }}
        keyboardType="number-pad"
        textContentType="oneTimeCode"
        autoComplete="sms-otp"
        autoFocus
        maxLength={6}
        style={{ letterSpacing: 8, fontWeight: "700" }}
        error={error}
      />
      <ErrorBanner message={error} />
      {wait > 0 ? (
        <T muted variant="bodyS">{t("auth.otp.resendIn", { seconds: wait })}</T>
      ) : (
        <Pressable accessibilityRole="button" onPress={resend} hitSlop={12} style={{ minHeight: 44, justifyContent: "center", alignSelf: "flex-start" }}>
          <T variant="button" style={{ color: theme.primary }}>{t("auth.otp.resend")}</T>
        </Pressable>
      )}
    </Screen>
  );
}
