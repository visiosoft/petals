import { useState } from "react";
import { router } from "expo-router";
import { Screen, T } from "@petals/mobile";
import { useT } from "../lib/i18n";
import { usePartner } from "../lib/partner";
import { Banner, TopBar } from "../components/common";
import { BankForm } from "../components/SignupSteps";

/** Bank details (masked); replace with a new account. */
export default function Bank() {
  const { t } = useT();
  const { me, setMe } = usePartner();
  const [saved, setSaved] = useState(false);
  if (!me) return null;
  return (
    <Screen>
      <TopBar title={t("profile.bank")} onBack={() => router.back()} sos={false} />
      <T muted>{t("bank.subtitle")}</T>
      {saved ? <Banner tone="success" text={t("common.saved")} /> : null}
      <BankForm me={me} onSaved={setMe} onDone={() => setSaved(true)} submitLabel={t("bank.update")} />
      <T variant="bodyS" muted>{t("bank.encrypted")}</T>
    </Screen>
  );
}
