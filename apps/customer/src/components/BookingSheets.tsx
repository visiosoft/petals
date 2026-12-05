import { useEffect, useState } from "react";
import { View } from "react-native";
import { Chip, ErrorBanner, T, useAuth } from "@petals/mobile";
import { useQuery } from "../hooks/useQuery";
import { useCatalog } from "../hooks/useCatalog";
import { useT } from "../lib/i18n";
import type { Availability, BookingDetail } from "../lib/types";
import { DateStrip, SlotGrid } from "./booking";
import { Banner, Btn, ChipRow, ErrorState, KV, LoadingBlock, Sheet, TextArea } from "./ui";

/** Design CustBookings 3: pick a new date and start time from live availability. */
export function RescheduleSheet({ b, visible, onClose, onDone }: { b: BookingDetail; visible: boolean; onClose: () => void; onDone: (b: BookingDetail) => void }) {
  const { api } = useAuth();
  const tr = useT();
  const { t } = tr;
  const [date, setDate] = useState<string | null>(null);
  const [startAt, setStartAt] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const path =
    visible && b.service
      ? `/v1/availability?serviceId=${b.service.id}&durationMin=${b.durationMin}&cleaners=${b.cleaners}${date ? `&date=${date}` : ""}`
      : null;
  const avail = useQuery<Availability>(path);
  useEffect(() => {
    if (!date && avail.data) setDate(avail.data.date);
  }, [avail.data, date]);

  async function confirm() {
    if (!startAt) return;
    setBusy(true);
    setError(null);
    try {
      const updated = await api.post<BookingDetail>(`/v1/bookings/${b.id}/reschedule`, { startAt });
      onDone(updated);
      onClose();
    } catch (e) {
      setError(tr.err(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title={t("reschedule.title")}
      footer={
        <>
          <ErrorBanner message={error} />
          <Btn label={t("reschedule.confirm")} disabled={!startAt} loading={busy} onPress={confirm} />
        </>
      }
    >
      <T variant="bodyS" muted>#{b.ref} · {t("reschedule.free")}</T>
      {avail.data ? <DateStrip days={avail.data.days} value={date} onChange={(d) => (setDate(d), setStartAt(null))} /> : null}
      {avail.data && avail.data.date === date ? (
        avail.data.slots.some((s) => s.available) ? (
          <SlotGrid slots={avail.data.slots} value={startAt} onChange={(s) => setStartAt(s.startAt)} prices={false} />
        ) : (
          avail.data.slots.every((s) => s.tooSoon) ? (
            <Banner tone="warning" title={t("book.dayOver")} body={t("book.dayOverBody")} />
          ) : (
            <Banner tone="warning" title={t("book.fullyBooked")} body={t("book.fullyBookedBody")} />
          )
        )
      ) : avail.error ? (
        <ErrorState error={avail.error} onRetry={() => avail.reload()} />
      ) : (
        <LoadingBlock />
      )}
      {startAt ? <T variant="bodyS" muted>{t("reschedule.samePrice", { date: tr.date(startAt), price: tr.money(b.totalFils) })}</T> : null}
      {b.partners[0] ? <T variant="bodyS" muted>{t("reschedule.sameCleaner", { name: b.partners[0].name })}</T> : null}
    </Sheet>
  );
}

const REASONS = ["plans", "mistake", "price", "other"] as const;

/** Design CustBookings 4: fee rules, what applies now, reason, confirm. */
export function CancelSheet({
  b,
  visible,
  onClose,
  onDone,
  onReschedule,
}: {
  b: BookingDetail;
  visible: boolean;
  onClose: () => void;
  onDone: (b: BookingDetail) => void;
  onReschedule: () => void;
}) {
  const { api } = useAuth();
  const tr = useT();
  const { t } = tr;
  const { catalog } = useCatalog();
  const [reason, setReason] = useState<(typeof REASONS)[number] | null>(null);
  const [other, setOther] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const q = b.cancelQuote;
  const policy = catalog?.cancellation;

  const what =
    q.rule === "unpaid"
      ? t("cancel.now.unpaid")
      : q.rule === "free"
        ? t("cancel.now.free", { refund: tr.money(q.refundFils) })
        : q.rule === "partner_late"
          ? t("cancel.now.late", { refund: tr.money(q.refundFils) })
          : t("cancel.now.fee", { hours: Math.max(0, Math.round(q.hoursBefore)), fee: tr.money(q.feeFils), refund: tr.money(q.refundFils) });

  async function confirm() {
    if (!reason) return;
    setBusy(true);
    setError(null);
    try {
      const text = reason === "other" ? other.trim() || t("cancel.reason.other") : t(`cancel.reason.${reason}`);
      const res = await api.post<{ feeFils: number; refundFils: number; booking: BookingDetail }>(`/v1/bookings/${b.id}/cancel`, { reason: text });
      onDone(res.booking);
      onClose();
    } catch (e) {
      setError(tr.err(e));
    } finally {
      setBusy(false);
    }
  }

  const canReschedule = ["requested", "confirmed", "partner_assigned", "rescheduled"].includes(b.status);
  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title={t("cancel.title")}
      footer={
        <>
          <ErrorBanner message={error} />
          <Btn
            variant="danger"
            label={q.feeFils > 0 ? t("cancel.confirmFee", { fee: tr.money(q.feeFils) }) : t("cancel.confirm")}
            disabled={!reason || !q.allowed}
            loading={busy}
            onPress={confirm}
          />
          {canReschedule ? (
            <Btn
              variant="ghost"
              label={t("cancel.rescheduleInstead")}
              onPress={() => {
                onClose();
                onReschedule();
              }}
            />
          ) : null}
        </>
      }
    >
      <T variant="bodyS" muted>#{b.ref}</T>
      {policy ? (
        <View style={{ gap: 2 }}>
          <KV label={t("cancel.rule.before", { hours: policy.freeHoursBefore })} value={t("cancel.rule.free")} />
          <KV label={t("cancel.rule.within", { hours: policy.freeHoursBefore })} value={t("cancel.rule.fee", { fee: tr.money(policy.lateFeeFils) })} />
          <KV label={t("cancel.rule.onTheWay")} value={t("cancel.rule.percent", { pct: policy.onTheWayPercentBps / 100 })} />
        </View>
      ) : null}
      {q.allowed ? <Banner tone={q.feeFils > 0 ? "warning" : "info"} body={what} /> : <Banner tone="error" body={t("cancel.notAllowed")} />}
      <T style={{ fontWeight: "700" }}>{t("cancel.reason")}</T>
      <ChipRow>
        {REASONS.map((r) => (
          <Chip key={r} label={t(`cancel.reason.${r}`)} selected={reason === r} onPress={() => setReason(r)} />
        ))}
      </ChipRow>
      {reason === "other" ? <TextArea label={t("cancel.reasonOther")} value={other} onChangeText={setOther} maxLength={200} /> : null}
    </Sheet>
  );
}
