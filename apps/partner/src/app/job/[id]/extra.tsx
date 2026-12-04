import { useState } from "react";
import { Image, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { Button, Card, Chip, Divider, Empty, ErrorBanner, Field, PriceLine, Screen, SectionTitle, T, useAuth } from "@petals/mobile";
import { VAT_RATE_BPS, percentOf } from "@petals/shared";
import { useT } from "../../../lib/i18n";
import { useJob } from "../../../hooks/useJob";
import { captureAndUpload } from "../../../lib/device";
import { Loader, OutlineButton, Stepper, TopBar, choosePhotoSource } from "../../../components/common";

/** Extra-charge request: item from the Petals price list, quantity, note and a required photo. */
export default function ExtraCharge() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const tx = useT();
  const { t } = tx;
  const { api } = useAuth();
  const { job, error, loading, reload } = useJob(id);
  const [addonId, setAddonId] = useState<string | null>(null);
  const [qty, setQty] = useState(1);
  const [note, setNote] = useState("");
  const [photo, setPhoto] = useState<{ key: string; localUri: string } | null>(null);
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const items = job?.priceList ?? [];
  const item = items.find((i) => i.id === addonId);
  const amount = item ? item.priceFils * qty : 0;
  const tax = percentOf(amount, VAT_RATE_BPS);

  const takePhoto = async () => {
    setFormError(null);
    const source = await choosePhotoSource(tx);
    if (!source) return;
    setUploading(true);
    try {
      const up = await captureAndUpload(api, "extra_charge", source);
      if (up) setPhoto({ key: up.key, localUri: up.localUri });
    } catch (e) {
      setFormError(tx.err(e));
    } finally {
      setUploading(false);
    }
  };

  const send = async () => {
    if (!item || !photo) return;
    setBusy(true);
    setFormError(null);
    try {
      await api.post(`/v1/partner/jobs/${id}/extra-charges`, { addonId: item.id, quantity: qty, note: note.trim() || undefined, photoKey: photo.key });
      router.back();
    } catch (e) {
      setFormError(tx.err(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen footer={job && items.length ? <Button label={t("extra.send", { name: job.customer.name })} onPress={() => void send()} loading={busy} disabled={!item || !photo} /> : null}>
      <TopBar title={t("extra.request")} subtitle={job ? `#${job.ref}` : null} onBack={() => router.back()} bookingId={id} />
      <Loader loading={loading} error={error} onRetry={() => void reload()} hasData={!!job}>
        {job && !items.length ? (
          <Empty title={t("extra.noItems")} body={t("extra.noItemsBody")} />
        ) : job ? (
          <View style={{ gap: 14 }}>
            <SectionTitle>{t("extra.workNeeded")}</SectionTitle>
            <View style={{ gap: 8 }}>
              {items.map((i) => (
                <Chip key={i.id} label={tx.name(i)} hint={tx.money(i.priceFils)} selected={addonId === i.id} onPress={() => setAddonId(i.id)} />
              ))}
            </View>
            <SectionTitle>{t("extra.quantity")}</SectionTitle>
            <Stepper value={qty} onChange={setQty} min={1} max={20} />
            {item ? (
              <Card>
                <PriceLine label={t("extra.standardPrice")} fils={amount} />
                {tax > 0 ? <PriceLine label={t("extra.tax")} fils={tax} /> : null}
                <Divider />
                <PriceLine label={t("extra.customerPays")} fils={amount + tax} strong />
                <PriceLine label={t("extra.yourShare")} fils={item.partnerShareFils * qty} />
                <T variant="caption" muted>{t("extra.fixedPrices")}</T>
              </Card>
            ) : null}
            <Field label={t("extra.note", { name: job.customer.name })} value={note} onChangeText={setNote} multiline maxLength={500} />
            <SectionTitle>{t("extra.photo")}</SectionTitle>
            {photo ? <Image source={{ uri: photo.localUri }} style={{ width: "100%", height: 180, borderRadius: 12 }} accessibilityIgnoresInvertColors /> : null}
            <OutlineButton label={uploading ? t("common.uploading") : photo ? t("extra.retakePhoto") : t("extra.addPhoto")} onPress={() => void takePhoto()} loading={uploading} />
            <T variant="bodyS" muted>{t("extra.approvalNote", { name: job.customer.name })}</T>
            <ErrorBanner message={formError} />
          </View>
        ) : null}
      </Loader>
    </Screen>
  );
}
