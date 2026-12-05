import { useState } from "react";
import { Image, Pressable, Switch, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { Button, Chip, ErrorBanner, Field, Screen, SectionTitle, T, useAuth, useTheme } from "@petals/mobile";
import { useT } from "../lib/i18n";
import { captureAndUpload } from "../lib/device";
import { Banner, OutlineButton, TopBar, choosePhotoSource } from "../components/common";
import type { StringKey } from "../strings";

const CATEGORIES = ["unsafe", "broke", "injury", "notHome", "pet", "payout", "other"] as const;
type Category = (typeof CATEGORIES)[number];

/** Report an incident (or a payout/support question) with photos and details. */
export default function IncidentNew() {
  const { bookingId, ref, category: initial } = useLocalSearchParams<{ bookingId?: string; ref?: string; category?: string }>();
  const tx = useT();
  const { t } = tx;
  const { api } = useAuth();
  const theme = useTheme();
  const [category, setCategory] = useState<Category | null>(CATEGORIES.includes(initial as Category) ? (initial as Category) : null);
  const [details, setDetails] = useState("");
  const [told, setTold] = useState(false);
  const [photos, setPhotos] = useState<{ key: string; localUri: string }[]>([]);
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<string | null>(null);

  const addPhoto = async () => {
    setError(null);
    const source = await choosePhotoSource(tx);
    if (!source) return;
    setUploading(true);
    try {
      const up = await captureAndUpload(api, "issue", source);
      if (up) setPhotos((p) => [...p, { key: up.key, localUri: up.localUri }].slice(0, 6));
    } catch (e) {
      setError(tx.err(e));
    } finally {
      setUploading(false);
    }
  };

  const send = async () => {
    if (!category) return;
    setBusy(true);
    setError(null);
    try {
      // The API has no incident category field: the category goes at the start of the description (in English for ops).
      const label = tx.t(`incident.cat.${category}` as StringKey);
      const description = [`[${label}]`, details.trim(), told ? "(Customer was told)" : null].filter(Boolean).join(" ");
      const issue = await api.post<{ ref?: string }>("/v1/partner/incidents", {
        bookingId: bookingId || null,
        type: category === "payout" ? "payout" : category === "other" ? "other" : "incident",
        description,
        photoKeys: photos.map((p) => p.key),
      });
      setSent(issue.ref ?? "");
    } catch (e) {
      setError(tx.err(e));
    } finally {
      setBusy(false);
    }
  };

  if (sent != null) {
    return (
      <Screen footer={<Button label={t("common.done")} onPress={() => router.back()} />}>
        <TopBar title={t("incident.report")} onBack={() => router.back()} sos={false} />
        <Banner tone="success" text={t("incident.sent", { ref: sent })} />
        <OutlineButton label={t("profile.incidents")} onPress={() => router.replace("/incidents")} />
      </Screen>
    );
  }

  return (
    <Screen footer={<Button label={t("incident.send")} onPress={() => void send()} loading={busy} disabled={!category || details.trim().length < 5} />}>
      <TopBar title={t("incident.report")} subtitle={ref ? `#${ref}` : null} onBack={() => router.back()} bookingId={bookingId} />
      <SectionTitle>{t("incident.what")}</SectionTitle>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {CATEGORIES.map((c) => <Chip key={c} label={t(`incident.cat.${c}`)} selected={category === c} onPress={() => setCategory(c)} />)}
      </View>
      {category === "unsafe" ? <Banner tone="error" text={t("incident.unsafeHint")} /> : null}
      <SectionTitle>{t("incident.photos")}</SectionTitle>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {photos.map((p) => (
          <Pressable key={p.key} accessibilityRole="button" accessibilityLabel={t("incident.removePhoto")} onPress={() => setPhotos((list) => list.filter((x) => x.key !== p.key))}>
            <Image source={{ uri: p.localUri }} style={{ width: 80, height: 80, borderRadius: 10 }} accessibilityIgnoresInvertColors />
          </Pressable>
        ))}
        {photos.length < 6 ? (
          <Pressable accessibilityRole="button" onPress={() => void addPhoto()} disabled={uploading} style={{ width: 80, height: 80, borderRadius: 10, borderWidth: 1.5, borderStyle: "dashed", borderColor: theme.border, alignItems: "center", justifyContent: "center" }}>
            <T variant="bodyS" style={{ color: theme.primary, fontWeight: "700" }}>{uploading ? "…" : t("photo.add")}</T>
          </Pressable>
        ) : null}
      </View>
      <Field label={t("incident.details")} value={details} onChangeText={setDetails} multiline maxLength={1800} style={{ minHeight: 100, textAlignVertical: "top" }} />
      {category && category !== "payout" ? (
        <Pressable accessibilityRole="switch" accessibilityState={{ checked: told }} onPress={() => setTold(!told)} style={{ flexDirection: "row", alignItems: "center", minHeight: 48 }}>
          <T style={{ flex: 1 }}>{t("incident.toldCustomer")}</T>
          <Switch value={told} onValueChange={setTold} trackColor={{ true: theme.primary }} />
        </Pressable>
      ) : null}
      {category === "broke" ? <T variant="bodyS" muted>{t("incident.damageHint")}</T> : null}
      <ErrorBanner message={error} />
    </Screen>
  );
}
