import { useState } from "react";
import { Image, View } from "react-native";
import { ErrorBanner, Field, Icon, T, useAuth, useTheme } from "@petals/mobile";
import { useT } from "../lib/i18n";
import { captureAndUpload } from "../lib/device";
import { isoToMdy, maskDate, parseMdy, localDate } from "../lib/dates";
import type { DocumentType, PartnerDocument, PartnerMe } from "../lib/types";
import type { StringKey } from "../strings";
import { choosePhotoSource } from "./common";
import { Card, PillButton, StatusPill } from "./ui";

export const EXPIRY_REQUIRED: DocumentType[] = ["id_back"];
const EXPIRY_OPTIONAL: DocumentType[] = ["work_authorization"];

/** One document: status, expiry, reject reason and a photo upload button. */
export function DocumentCard({
  type,
  doc,
  onSaved,
  optional,
  front,
  forceExpiry,
}: {
  type: DocumentType;
  doc?: PartnerDocument;
  onSaved: (me: PartnerMe) => void;
  optional?: boolean;
  front?: boolean;
  /** Ask for an expiry date even if this type doesn't require one (driving licence). */
  forceExpiry?: boolean;
}) {
  const tx = useT();
  const { t, err } = tx;
  const { api } = useAuth();
  const theme = useTheme();
  const needsExpiry = EXPIRY_REQUIRED.includes(type) || EXPIRY_OPTIONAL.includes(type) || !!forceExpiry;
  const [expiry, setExpiry] = useState(doc?.status === "rejected" ? "" : isoToMdy(doc?.expiresOn));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);

  const upload = async () => {
    setError(null);
    let expiresOn: string | null = null;
    if (needsExpiry) {
      expiresOn = parseMdy(expiry);
      if (!expiresOn) {
        if (EXPIRY_REQUIRED.includes(type) || expiry.trim()) return setError(t("docs.expiryInvalid"));
      } else if (expiresOn < localDate()) return setError(t("err.document_expired"));
    }
    const source = front ? "camera" : await choosePhotoSource(tx);
    if (!source) return;
    setBusy(true);
    try {
      const up = await captureAndUpload(api, "document", source, { front });
      if (!up) return;
      setPreview(up.localUri);
      const me = await api.post<PartnerMe>("/v1/partner/documents", { type, fileKey: up.key, expiresOn });
      onSaved(me);
    } catch (e) {
      setError(err(e));
    } finally {
      setBusy(false);
    }
  };

  const status = doc
    ? doc.status === "rejected"
      ? <StatusPill tone="error" icon="close-circle" label={t("docs.status.rejected")} />
      : doc.daysLeft != null && doc.daysLeft < 0
        ? <StatusPill tone="error" icon="alert-circle" label={t("docs.expired")} />
        : doc.daysLeft != null && doc.daysLeft <= 30
          ? <StatusPill tone="warning" icon="time-outline" label={t("docs.daysLeft", { n: doc.daysLeft })} />
          : doc.status === "approved"
            ? <StatusPill tone="success" icon="checkmark-circle" label={t("docs.status.approved")} />
            : <StatusPill tone="info" icon="hourglass-outline" label={t("docs.status.pending")} />
    : <StatusPill label={optional ? t("docs.optional") : t("docs.notAdded")} />;

  const img = preview ?? (doc && doc.status !== "rejected" ? doc.url : null);
  const hint = `docs.hint.${type}` as StringKey;

  return (
    <Card>
      <View style={{ flexDirection: "row", gap: 12, alignItems: "center" }}>
        {img ? (
          <Image source={{ uri: img }} style={{ width: 72, height: 72, borderRadius: 18, backgroundColor: theme.raised }} accessibilityIgnoresInvertColors />
        ) : (
          <View style={{ width: 72, height: 72, borderRadius: 18, backgroundColor: theme.primarySoft, borderWidth: 1.5, borderStyle: "dashed", borderColor: theme.primary, alignItems: "center", justifyContent: "center" }}>
            <Icon name="camera-outline" size={28} color={theme.primary} />
          </View>
        )}
        <View style={{ flex: 1, gap: 4 }}>
          <T variant="h4" style={{ fontWeight: "800" }}>{t(`doc.${type}` as StringKey)}</T>
          <T variant="bodyS" muted>
            {doc?.expiresOn && doc.status !== "rejected" ? t("docs.expires", { date: tx.dt(`${doc.expiresOn}T12:00:00Z`, { weekday: false, time: false, year: true }) }) : t(hint)}
          </T>
          {status}
        </View>
      </View>
      {doc?.status === "rejected" && doc.rejectReason ? <ErrorBanner message={doc.rejectReason} /> : null}
      {needsExpiry ? (
        <Field
          label={EXPIRY_REQUIRED.includes(type) ? t("docs.expiry") : t("docs.expiryOptional")}
          placeholder={t("fmt.datePlaceholder")}
          keyboardType="number-pad"
          value={expiry}
          onChangeText={(v) => setExpiry(maskDate(v))}
          maxLength={10}
        />
      ) : null}
      <ErrorBanner message={error} />
      <PillButton
        tone={doc && doc.status !== "rejected" ? "soft" : "primary"}
        icon="cloud-upload-outline"
        label={busy ? t("common.uploading") : doc ? (doc.status === "rejected" ? t("docs.retake") : t("docs.replace")) : front ? t("selfie.take") : t("docs.add")}
        onPress={() => void upload()}
        loading={busy}
      />
    </Card>
  );
}
