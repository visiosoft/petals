import { useState } from "react";
import { View } from "react-native";
import { router } from "expo-router";
import { ErrorBanner, Field, T, useAuth } from "@petals/mobile";
import type { PublicUser } from "@petals/shared";
import { Btn, Page } from "../../components/ui";
import { useT } from "../../lib/i18n";
import { saveInvite } from "../../lib/invite";

/** Design CustOnboarding 5: "Nice to meet you" — name, optional email and referral code. */
export default function ProfileStep() {
  const { api, user, setUser } = useAuth();
  const { t, err } = useT();
  const [name, setName] = useState(user?.name ?? "");
  const [email, setEmail] = useState(user?.email ?? "");
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true);
    setError(null);
    try {
      const res = await api.patch<{ user: PublicUser }>("/v1/me", { name: name.trim() });
      if (email.trim() && email.trim() !== user?.email) await api.patch("/v1/me/email", { email: email.trim() });
      if (code.trim()) {
        try {
          const applied = await api.post<{ inviteCode?: string }>("/v1/me/referral", { code: code.trim() });
          // An affiliate's code: kept for the booking, where it is filled in.
          if (applied.inviteCode) await saveInvite(applied.inviteCode);
        } catch (e) {
          setError(err(e));
          setUser({ ...res.user, email: email.trim() || res.user.email, isNew: false });
          setBusy(false);
          return;
        }
      }
      setUser({ ...res.user, email: email.trim() || res.user.email, isNew: false });
      router.replace("/onboarding/notifications");
    } catch (e) {
      setError(err(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Page footer={<Btn label={t("common.continue")} onPress={save} loading={busy} disabled={name.trim().length < 2} />}>
      <View style={{ gap: 8, marginTop: 32 }}>
        <T variant="h2">{t("onboarding.profile.title")}</T>
        <T muted>{t("onboarding.profile.subtitle")}</T>
      </View>
      <Field label={t("onboarding.profile.name")} value={name} onChangeText={setName} autoComplete="name" textContentType="name" autoFocus autoCapitalize="words" />
      <Field
        label={t("onboarding.profile.email")}
        value={email}
        onChangeText={setEmail}
        keyboardType="email-address"
        autoComplete="email"
        textContentType="emailAddress"
        autoCapitalize="none"
      />
      <Field label={t("onboarding.profile.referral")} value={code} onChangeText={(v) => setCode(v.toUpperCase())} autoCapitalize="characters" autoCorrect={false} />
      <ErrorBanner message={error} />
      {error && code ? <Btn variant="ghost" label={t("onboarding.profile.skipReferral")} onPress={() => router.replace("/onboarding/notifications")} /> : null}
    </Page>
  );
}
