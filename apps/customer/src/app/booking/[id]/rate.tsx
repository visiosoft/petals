import { useState } from "react";
import { View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { Chip, ErrorBanner, Field, Icon, T, useAuth } from "@petals/mobile";
import { Avatar, Banner, Btn, ChipRow, ErrorState, LoadingBlock, Page, Stars, TextArea, colors } from "../../../components/ui";
import { useCatalog } from "../../../hooks/useCatalog";
import { useQuery } from "../../../hooks/useQuery";
import { useT } from "../../../lib/i18n";
import { bookHref } from "../../../lib/nav";
import { openCheckout } from "../../../lib/pay";
import type { BookingDetail, Favourite } from "../../../lib/types";

const TIPS = [0, 1000, 2000, 3000];

/** Design CompletionFlow: rate your clean, tip (100% to the cleaner), comment, then rebook / make it weekly. */
export default function Rate() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { api } = useAuth();
  const tr = useT();
  const { t } = tr;
  const { catalog } = useCatalog();
  const q = useQuery<BookingDetail>(`/v1/bookings/${id}`);
  const favs = useQuery<Favourite[]>("/v1/me/favourites");
  const [stars, setStars] = useState(0);
  const [tip, setTip] = useState(0);
  const [custom, setCustom] = useState("");
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [favBusy, setFavBusy] = useState(false);

  const b = q.data;
  if (!b) return <Page onBack title={t("rate.title")}>{q.error ? <ErrorState error={q.error} onRetry={() => q.reload()} /> : <LoadingBlock />}</Page>;
  const partner = b.partners[0];
  const name = partner?.name ?? t("track.cleaner");
  const tipFils = custom ? Math.round(Number(custom.replace(",", ".")) * 100) || 0 : tip;
  const isFav = !!partner && !!favs.data?.some((f) => f.partnerId === partner.id);

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      const res = await api.post<{ tip: null | { paid: boolean; checkoutUrl?: string } }>(`/v1/bookings/${id}/rating`, {
        stars,
        comment: comment.trim() || null,
        tipFils: tipFils > 0 ? tipFils : undefined,
      });
      if (res.tip && !res.tip.paid && res.tip.checkoutUrl) await openCheckout(res.tip.checkoutUrl);
      setSent(true);
    } catch (e) {
      setError(tr.err(e));
    } finally {
      setBusy(false);
    }
  }

  if (sent) {
    return (
      <Page onBack={() => router.back()} title="" footer={<Btn variant="ghost" label={t("common.done")} onPress={() => router.back()} />}>
        <View style={{ alignItems: "center", gap: 10, marginTop: 24 }}>
          <View style={{ width: 80, height: 80, borderRadius: 40, backgroundColor: colors.successBg, alignItems: "center", justifyContent: "center" }}>
            <Icon name="checkmark" size={44} color={colors.success} />
          </View>
          <T variant="h2" style={{ textAlign: "center" }}>{t("rate.thanks")}</T>
        </View>
        {partner ? (
          <Btn
            variant="secondary"
            label={isFav ? t("fav.saved", { name }) : t("fav.add", { name })}
            disabled={isFav}
            loading={favBusy}
            onPress={async () => {
              setFavBusy(true);
              await api.put(`/v1/me/favourites/${partner.id}`).catch((e) => setError(tr.err(e)));
              await favs.reload(true);
              setFavBusy(false);
            }}
          />
        ) : null}
        <ErrorBanner message={error} />
        {b.service && !b.businessId ? <Btn label={partner ? t("report.rebookName", { name }) : t("report.bookAgain")} onPress={() => router.replace(bookHref({ fromBooking: b }))} /> : null}
        {b.service && !b.subscriptionId && !b.businessId && catalog?.plans.weeklyBps ? (
          <Banner tone="sand" title={t("report.makeWeekly", { pct: catalog.plans.weeklyBps / 100 })}>
            <Btn small label={t("report.makeWeeklyCta")} onPress={() => router.replace(bookHref({ fromBooking: b, frequency: "weekly" }))} />
          </Banner>
        ) : null}
      </Page>
    );
  }

  return (
    <Page onBack title={t("rate.title")} footer={<><ErrorBanner message={error} /><Btn label={t("rate.submit")} disabled={!stars} loading={busy} onPress={submit} /></>}>
      <View style={{ alignItems: "center", gap: 10 }}>
        <Avatar name={name} size={72} />
        <T variant="h3">{t("rate.how", { name })}</T>
        <Stars value={stars} onChange={setStars} size={44} />
      </View>
      <View style={{ gap: 10 }}>
        <T style={{ fontWeight: "700" }}>{t("rate.tip")}</T>
        <T variant="bodyS" muted>{t("rate.tipNote", { name })}</T>
        <ChipRow>
          {TIPS.map((f) => (
            <Chip key={f} label={f ? tr.money(f) : t("rate.noTip")} selected={!custom && tip === f} onPress={() => (setTip(f), setCustom(""))} />
          ))}
        </ChipRow>
        <Field label={t("rate.customTip")} value={custom} onChangeText={(v) => setCustom(v.replace(/[^\d.,]/g, ""))} keyboardType="decimal-pad" prefix="AED" />
      </View>
      <TextArea label={t("rate.review")} value={comment} onChangeText={setComment} maxLength={1000} />
    </Page>
  );
}
