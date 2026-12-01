import { useEffect, useState } from "react";
import { View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { Card, ErrorBanner, StatusBadge, T, useAuth, useTheme, useBookingRoom } from "@petals/mobile";
import { Banner, Btn, ErrorState, KV, LoadingBlock, Page, colors } from "../../components/ui";
import { useQuery } from "../../hooks/useQuery";
import { clock } from "../../lib/dates";
import { useT } from "../../lib/i18n";
import { openCheckout } from "../../lib/pay";
import type { BookingDetail } from "../../lib/types";

/**
 * After checkout: "You're booked" (design BookingFlow last screen), or the payment-failed
 * state with the slot hold countdown and a retry (design CustIssues 6).
 */
export default function BookingResult() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { api } = useAuth();
  const theme = useTheme();
  const tr = useT();
  const { t } = tr;
  useBookingRoom(id);
  const q = useQuery<BookingDetail>(`/v1/bookings/${id}`, { live: true, onLive: (_e, p) => (p as { id?: string })?.id === id || _e === "notification" });
  const b = q.data;
  const [now, setNow] = useState(Date.now());
  const [paying, setPaying] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // The webhook may land a moment after the browser closes — check again a few times.
  useEffect(() => {
    if (!b || b.status !== "requested" || b.paymentStatus !== "unpaid") return;
    const tick = setInterval(() => setNow(Date.now()), 1000);
    const poll = setInterval(() => void q.reload(true), 4000);
    return () => {
      clearInterval(tick);
      clearInterval(poll);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [b?.status, b?.paymentStatus]);

  async function payAgain() {
    setPaying(true);
    setError(null);
    try {
      const url = b?.pendingCheckoutUrl ?? (await api.post<{ checkoutUrl: string | null }>(`/v1/bookings/${id}/pay`)).checkoutUrl;
      if (url) await openCheckout(url);
      await q.reload(true);
    } catch (e) {
      setError(tr.err(e));
    } finally {
      setPaying(false);
    }
  }

  if (!b) return <Page>{q.error ? <ErrorState error={q.error} onRetry={() => q.reload()} /> : <LoadingBlock />}</Page>;

  const paid = b.paymentStatus !== "unpaid" || b.status !== "requested";
  const toHome = () => router.replace("/home");

  if (b.status === "cancelled") {
    return (
      <Page footer={<Btn label={t("result.backHome")} onPress={toHome} />}>
        <View style={{ gap: 8, marginTop: 48 }}>
          <T variant="h2">{t("result.expiredTitle")}</T>
          <T muted>{t("result.expiredBody")}</T>
        </View>
      </Page>
    );
  }

  if (!paid) {
    const left = b.holdExpiresAt ? new Date(b.holdExpiresAt).getTime() - now : 0;
    return (
      <Page
        title={t("result.paymentTitle")}
        onBack={toHome}
        footer={
          <>
            <ErrorBanner message={error} />
            <Btn label={t("book.pay", { amount: tr.money(b.totalFils - b.paidFils) })} loading={paying} onPress={payAgain} />
            <Btn variant="ghost" label={t("result.checkAgain")} onPress={() => q.reload()} />
          </>
        }
      >
        <Banner tone="error" title={t("result.notPaidTitle")} body={t("result.notPaidBody")} />
        {left > 0 ? (
          <Card style={{ alignItems: "center" }}>
            <T muted>{t("result.holding", { time: tr.date(b.startAt) })}</T>
            <T variant="display" style={{ color: theme.primary }}>{clock(left).slice(3)}</T>
          </Card>
        ) : null}
        <Card>
          <KV label={t("result.booking")} value={`#${b.ref}`} />
          <KV label={t("price.total")} value={tr.money(b.totalFils)} strong />
        </Card>
      </Page>
    );
  }

  return (
    <Page
      footer={
        <>
          <Btn label={t("result.track")} onPress={() => router.replace({ pathname: "/booking/[id]", params: { id: b.id } })} />
          <Btn variant="ghost" label={t("result.backHome")} onPress={toHome} />
        </>
      }
    >
      <View style={{ alignItems: "center", gap: 12, marginTop: 40 }}>
        <View style={{ width: 88, height: 88, borderRadius: 44, backgroundColor: colors.successBg, alignItems: "center", justifyContent: "center" }}>
          <T style={{ fontSize: 44, lineHeight: 52, color: colors.success, fontWeight: "800" }}>✓</T>
        </View>
        <T variant="h1" style={{ textAlign: "center" }}>{t("result.booked")}</T>
        <T muted style={{ textAlign: "center" }}>{tr.date(b.startAt)}</T>
      </View>
      <Card>
        <KV label={t("result.booking")} value={`#${b.ref}`} />
        <KV label={b.paymentMethod === "invoice" ? t("result.invoiced") : t("result.paid")} value={tr.money(b.paymentMethod === "invoice" ? b.totalFils : b.paidFils)} />
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
          <T muted>{t("result.status")}</T>
          <StatusBadge status={b.status} />
        </View>
      </Card>
      {b.subscriptionId ? <T variant="bodyS" muted>{t("result.subscriptionNote")}</T> : null}
    </Page>
  );
}
