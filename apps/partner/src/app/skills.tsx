import { useState } from "react";
import { View } from "react-native";
import { router } from "expo-router";
import { Chip, ErrorBanner, Screen, SectionTitle, T, useAuth } from "@petals/mobile";
import { useT } from "../lib/i18n";
import { usePartner } from "../lib/partner";
import type { PartnerMe } from "../lib/types";
import { Banner, ProfileLoading, TopBar } from "../components/common";
import { PillButton } from "../components/ui";
import { SkillsPicker, ZonesPicker } from "../components/SignupSteps";

/** Skills and service areas (can change any time). */
export default function Skills() {
  const { t } = useT();
  const { me, setMe } = usePartner();
  // Never show an empty form before the profile arrives: saving it would erase the cleaner's choices.
  if (!me) return <ProfileLoading title={t("profile.skills")} />;
  return <SkillsForm me={me} setMe={setMe} />;
}

function SkillsForm({ me, setMe }: { me: PartnerMe; setMe: (me: PartnerMe) => void }) {
  const { t, err } = useT();
  const { api } = useAuth();
  const [skills, setSkills] = useState<string[]>(me.profile.skills);
  const [zoneIds, setZoneIds] = useState<string[]>(me.profile.zoneIds);
  const [transport, setTransport] = useState(me.profile.hasTransport);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    setSaving(true);
    setError(null);
    setSaved(false);
    try {
      setMe(await api.patch<PartnerMe>("/v1/partner/me", { skills, zoneIds, hasTransport: transport }));
      setSaved(true);
    } catch (e) {
      setError(err(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Screen footer={<PillButton icon="checkmark" label={t("common.save")} onPress={() => void save()} loading={saving} disabled={!skills.length || !zoneIds.length} />}>
      <TopBar title={t("profile.skills")} onBack={() => router.back()} sos={false} />
      <T variant="h3" style={{ fontWeight: "800" }}>{t("skills.title")}</T>
      <SkillsPicker selected={skills} onChange={setSkills} />
      <T variant="h3" style={{ fontWeight: "800" }}>{t("areas.title")}</T>
      <ZonesPicker selected={zoneIds} onChange={setZoneIds} />
      <SectionTitle>{t("areas.transport")}</SectionTitle>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        <Chip label={t("areas.ownTransport")} selected={transport} onPress={() => setTransport(true)} />
        <Chip label={t("areas.publicTransport")} selected={!transport} onPress={() => setTransport(false)} />
      </View>
      <ErrorBanner message={error} />
      {saved ? <Banner tone="success" text={t("common.saved")} /> : null}
    </Screen>
  );
}
