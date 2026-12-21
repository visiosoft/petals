import { useState } from "react";
import { Image, Pressable, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import * as ImagePicker from "expo-image-picker";
import { Chip, ErrorBanner, T, useAuth, useTheme } from "@petals/mobile";
import { Btn, ChipRow, Page, Section, TextArea } from "../../components/ui";
import { useQuery } from "../../hooks/useQuery";
import { useT } from "../../lib/i18n";
import type { BookingDetail, IssueDetail, IssueType } from "../../lib/types";
import { ask } from "../../lib/alert";

const TYPES: IssueType[] = ["missed_area", "damage", "late", "behaviour", "billing", "other"];
const MAX_PHOTOS = 6;

type Photo = { uri: string; key?: string; uploading: boolean; failed?: boolean };

/** Design CustIssues 1: what went wrong, photos, description → send. */
export default function NewIssue() {
  const { bookingId } = useLocalSearchParams<{ bookingId?: string }>();
  const { api } = useAuth();
  const theme = useTheme();
  const tr = useT();
  const { t } = tr;
  const booking = useQuery<BookingDetail>(bookingId ? `/v1/bookings/${bookingId}` : null);
  const [type, setType] = useState<IssueType | null>(null);
  const [text, setText] = useState("");
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function addPhotos() {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      ask(t("issue.photosDenied"));
      return;
    }
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], allowsMultipleSelection: true, selectionLimit: MAX_PHOTOS - photos.length, quality: 0.6 });
    if (res.canceled) return;
    for (const asset of res.assets.slice(0, MAX_PHOTOS - photos.length)) {
      setPhotos((p) => [...p, { uri: asset.uri, uploading: true }]);
      const name = asset.fileName ?? `issue-${Date.now()}.jpg`;
      const typeMime = asset.mimeType ?? "image/jpeg";
      api
        .upload({ uri: asset.uri, name, type: typeMime }, "issue", name)
        .then((r) => setPhotos((p) => p.map((x) => (x.uri === asset.uri ? { ...x, key: r.key, uploading: false } : x))))
        .catch(() => setPhotos((p) => p.map((x) => (x.uri === asset.uri ? { ...x, uploading: false, failed: true } : x))));
    }
  }

  async function send() {
    if (!type) return;
    setBusy(true);
    setError(null);
    try {
      const issue = await api.post<IssueDetail>("/v1/issues", {
        bookingId: bookingId ?? null,
        type,
        description: text.trim(),
        photoKeys: photos.filter((p) => p.key).map((p) => p.key!),
      });
      router.replace({ pathname: "/issues/[id]", params: { id: issue.id } });
    } catch (e) {
      setError(tr.err(e));
    } finally {
      setBusy(false);
    }
  }

  const uploading = photos.some((p) => p.uploading);
  const b = booking.data;
  return (
    <Page
      onBack
      title={t("issue.reportTitle")}
      footer={
        <>
          <ErrorBanner message={error} />
          <Btn label={t("issue.send")} disabled={!type || text.trim().length < 5 || uploading} loading={busy} onPress={send} />
        </>
      }
    >
      {b ? <T muted>#{b.ref} · {tr.name(b.service)} · {tr.date(b.startAt, { time: false })}</T> : null}
      <Section title={t("issue.what")}>
        <ChipRow>
          {TYPES.map((ty) => (
            <Chip key={ty} label={t(`issue.type.${ty}`)} selected={type === ty} onPress={() => setType(ty)} />
          ))}
        </ChipRow>
      </Section>
      <Section title={t("issue.addPhotos")}>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {photos.map((p) => (
            <Pressable
              key={p.uri}
              accessibilityRole="button"
              accessibilityLabel={t("issue.removePhoto")}
              onPress={() => setPhotos((all) => all.filter((x) => x.uri !== p.uri))}
              style={{ width: 88, height: 88, borderRadius: 12, overflow: "hidden", opacity: p.uploading ? 0.5 : 1, borderWidth: p.failed ? 2 : 0, borderColor: theme.errorText }}
            >
              <Image source={{ uri: p.uri }} style={{ width: "100%", height: "100%" }} />
            </Pressable>
          ))}
          {photos.length < MAX_PHOTOS ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("issue.addPhotos")}
              onPress={addPhotos}
              style={{ width: 88, height: 88, borderRadius: 12, borderWidth: 1.5, borderStyle: "dashed", borderColor: theme.border, alignItems: "center", justifyContent: "center" }}
            >
              <T variant="h2" muted>+</T>
            </Pressable>
          ) : null}
        </View>
        {photos.some((p) => p.failed) ? <T variant="bodyS" style={{ color: theme.errorText }}>{t("issue.uploadFailed")}</T> : null}
      </Section>
      <TextArea label={t("issue.tellUs")} value={text} onChangeText={setText} maxLength={2000} placeholder={t("issue.tellUsPlaceholder")} />
      <T variant="bodyS" muted>{t("issue.replyTime")}</T>
    </Page>
  );
}
