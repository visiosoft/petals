import { useEffect, useState } from "react";
import { router } from "expo-router";
import { ErrorBanner, Field, T, useAuth } from "@petals/mobile";
import { formatPhone, type PublicUser } from "@petals/shared";
import { Btn, Page } from "../../components/ui";
import { useQuery } from "../../hooks/useQuery";
import { useT } from "../../lib/i18n";
import type { Summary } from "../../lib/types";

export default function ProfileEdit() {
  const { api, user, setUser } = useAuth();
  const { t, err } = useT();
  const summary = useQuery<Summary>("/v1/me/summary");
  const [name, setName] = useState(user?.name ?? "");
  const [email, setEmail] = useState(user?.email ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (summary.data?.email && !email) setEmail(summary.data.email);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [summary.data]);

  async function save() {
    setBusy(true);
    setError(null);
    try {
      const res = await api.patch<{ user: PublicUser }>("/v1/me", { name: name.trim() });
      const e = email.trim();
      if (e !== (summary.data?.email ?? user?.email ?? "")) await api.patch("/v1/me/email", { email: e || null });
      setUser({ ...res.user, email: e || null });
      router.back();
    } catch (e) {
      setError(err(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Page onBack title={t("profile.title")} footer={<Btn label={t("common.save")} loading={busy} disabled={name.trim().length < 2} onPress={save} />}>
      <Field label={t("onboarding.profile.name")} value={name} onChangeText={setName} autoCapitalize="words" autoComplete="name" />
      <Field label={t("onboarding.profile.email")} value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoComplete="email" />
      <T variant="bodyS" muted>{t("profile.phone", { phone: user?.phone ? formatPhone(user.phone) : "" })}</T>
      <ErrorBanner message={error} />
    </Page>
  );
}
