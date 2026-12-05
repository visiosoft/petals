import { useState } from "react";
import { Image, Modal, Pressable, View } from "react-native";
import { Button, Chip, ErrorBanner, Field, Icon, T, useAuth, useTheme } from "@petals/mobile";
import { useT } from "../../lib/i18n";
import { captureAndUpload, lastPoint } from "../../lib/device";
import type { ChecklistItem, JobAction, JobDetail, Gaps } from "../../lib/types";
import { OutlineButton, choosePhotoSource } from "../common";
import { Card, CheckCircle, IconBadge } from "../ui";

type Apply = (res: JobAction<unknown>) => unknown;

function PhotoSlot({ label, url, busy, onPress, disabled }: { label: string; url?: string; busy: boolean; onPress: () => void; disabled?: boolean }) {
  const theme = useTheme();
  const { t } = useT();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={busy || disabled}
      onPress={onPress}
      style={{ flex: 1, height: 132, borderRadius: 20, overflow: "hidden", backgroundColor: theme.primarySoft, borderWidth: url ? 0 : 1.5, borderStyle: "dashed", borderColor: theme.primary, opacity: disabled ? 0.45 : 1 }}
    >
      {url ? <Image source={{ uri: url }} style={{ width: "100%", height: "100%" }} accessibilityIgnoresInvertColors /> : null}
      <View style={{ position: "absolute", left: 10, top: 10, backgroundColor: url ? "rgba(11,20,19,0.7)" : theme.surface, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3 }}>
        <T variant="caption" style={{ color: url ? "#FFFFFF" : theme.primary, fontWeight: "800" }}>{label}</T>
      </View>
      {!url ? (
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 6, paddingTop: 18 }}>
          <Icon name="camera-outline" size={30} color={theme.primary} />
          <T variant="bodyS" style={{ color: theme.primary, fontWeight: "700" }}>{busy ? t("common.uploading") : t("photo.add")}</T>
        </View>
      ) : busy ? (
        <View style={{ position: "absolute", inset: 0, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(0,0,0,0.4)" }}>
          <T variant="bodyS" style={{ color: "#FFFFFF" }}>{t("common.uploading")}</T>
        </View>
      ) : null}
    </Pressable>
  );
}

/** Skip a task with a reason (shown to the customer and support). */
function SkipSheet({ item, onClose, onSkip }: { item: ChecklistItem | null; onClose: () => void; onSkip: (reason: string) => Promise<void> }) {
  const theme = useTheme();
  const { t } = useT();
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const presets = [t("skip.locked"), t("skip.customerAsked"), t("skip.notNeeded"), t("skip.unsafe")];
  return (
    <Modal visible={!!item} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.4)" }} onPress={onClose} accessibilityLabel={t("common.cancel")} />
      <View style={{ backgroundColor: theme.surface, padding: 20, gap: 12, borderTopLeftRadius: 28, borderTopRightRadius: 28 }}>
        <T variant="h4">{t("skip.title", { task: item?.task ?? "" })}</T>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {presets.map((p) => <Chip key={p} label={p} selected={reason === p} onPress={() => setReason(p)} />)}
        </View>
        <Field label={t("skip.reason")} value={reason} onChangeText={setReason} maxLength={200} />
        <Button
          label={t("skip.confirm")}
          disabled={reason.trim().length < 3}
          loading={busy}
          onPress={async () => {
            setBusy(true);
            await onSkip(reason.trim());
            setBusy(false);
            setReason("");
          }}
        />
        <Button variant="ghost" label={t("common.cancel")} onPress={onClose} />
      </View>
    </Modal>
  );
}

/**
 * One room: before photo, its checklist tasks (tap to tick, long-press or "Skip" to skip) and after photo.
 * `mode` "before" shows only the before photo (arrived, job not started yet).
 */
export function RoomCard({ job, room, mode, apply, onGaps }: { job: JobDetail; room: string; mode: "before" | "work"; apply: Apply; onGaps: (g: Gaps) => void }) {
  const tx = useT();
  const { t } = tx;
  const { api } = useAuth();
  const theme = useTheme();
  const [busy, setBusy] = useState<"before" | "after" | string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [skipItem, setSkipItem] = useState<ChecklistItem | null>(null);
  const items = job.checklist.filter((c) => c.room === room);
  const before = [...job.photos].reverse().find((p) => p.kind === "before" && p.room === room);
  const after = [...job.photos].reverse().find((p) => p.kind === "after" && p.room === room);
  const done = items.filter((i) => i.done || i.skippedReason).length;
  const missingTasks = job.gaps?.openTasks.some((g) => g.room === room);
  const missingAfter = job.gaps?.missingAfterPhotos.includes(room);

  const photo = async (kind: "before" | "after") => {
    setError(null);
    const source = await choosePhotoSource(tx, kind === "before" ? t("photo.beforeOf", { room }) : t("photo.afterOf", { room }));
    if (!source) return;
    setBusy(kind);
    try {
      const up = await captureAndUpload(api, "job_photo", source);
      if (!up) return;
      const at = await lastPoint();
      apply(await api.post<JobAction<unknown>>(`/v1/partner/jobs/${job.id}/photos`, { kind, room, fileKey: up.key, ...(at && { lat: at.lat, lng: at.lng }) }));
    } catch (e) {
      setError(tx.err(e));
    } finally {
      setBusy(null);
    }
  };

  const setItem = async (item: ChecklistItem, body: { done: boolean; skippedReason?: string | null }) => {
    setError(null);
    setBusy(item.id);
    try {
      const res = await api.patch<{ job: JobDetail; gaps: Gaps }>(`/v1/partner/jobs/${job.id}/checklist/${item.id}`, body);
      onGaps(res.gaps);
      apply({ result: null, job: res.job });
    } catch (e) {
      setError(tx.err(e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <Card style={missingTasks || missingAfter ? { borderWidth: 1.5, borderColor: theme.dark ? "#B45309" : "#F59E0B" } : undefined}>
      <View style={{ flexDirection: "row", alignItems: "center" }}>
        <IconBadge name="home-outline" size={36} />
        <T variant="h4" style={{ flex: 1, marginStart: 10, fontWeight: "800" }}>{room}</T>
        {mode === "work" && items.length ? <T variant="bodyS" muted>{t("job.tasksDone", { done, total: items.length })}</T> : null}
      </View>
      {mode === "work"
        ? items.map((item) => {
            const state = item.done ? "done" : item.skippedReason ? "skipped" : "open";
            return (
              <Pressable
                key={item.id}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: item.done, busy: busy === item.id }}
                disabled={busy === item.id}
                onPress={() => void setItem(item, { done: !item.done, skippedReason: null })}
                onLongPress={() => setSkipItem(item)}
                style={{ flexDirection: "row", alignItems: "center", gap: 12, minHeight: 48 }}
              >
                <CheckCircle state={state} />
                <View style={{ flex: 1 }}>
                  <T variant="bodyM" style={{ textDecorationLine: state === "done" ? "line-through" : "none", color: state === "done" ? theme.textMuted : theme.text }}>
                    {item.task}
                    {item.isAddon ? ` ${t("job.addonTag")}` : ""}
                  </T>
                  {item.skippedReason ? <T variant="caption" style={{ color: "#B45309" }}>{t("job.skipped", { reason: item.skippedReason })}</T> : null}
                </View>
                {state === "open" ? (
                  <Pressable accessibilityRole="button" onPress={() => setSkipItem(item)} hitSlop={8} style={{ minHeight: 44, justifyContent: "center", paddingHorizontal: 6 }}>
                    <T variant="caption" style={{ color: theme.primary, fontWeight: "700" }}>{t("skip.short")}</T>
                  </Pressable>
                ) : null}
              </Pressable>
            );
          })
        : null}
      <View style={{ flexDirection: "row", gap: 10 }}>
        <PhotoSlot label={t("photo.before")} url={before?.url} busy={busy === "before"} onPress={() => void photo("before")} />
        {mode === "work" ? <PhotoSlot label={t("photo.after")} url={after?.url} busy={busy === "after"} onPress={() => void photo("after")} disabled={!before && job.status !== "in_progress"} /> : null}
      </View>
      {missingAfter ? <T variant="caption" style={{ color: "#B45309" }}>{t("job.afterMissing")}</T> : null}
      <ErrorBanner message={error} />
      <SkipSheet
        item={skipItem}
        onClose={() => setSkipItem(null)}
        onSkip={async (reason) => {
          const it = skipItem;
          setSkipItem(null);
          if (it) await setItem(it, { done: false, skippedReason: reason });
        }}
      />
    </Card>
  );
}

/** Rooms in checklist order (before photos and tasks are grouped by these). */
export function jobRooms(job: JobDetail, fallback: string): string[] {
  const rooms: string[] = [];
  for (const c of job.checklist) if (!rooms.includes(c.room)) rooms.push(c.room);
  for (const p of job.photos) if (p.kind !== "evidence" && !rooms.includes(p.room)) rooms.push(p.room);
  return rooms.length ? rooms : [fallback];
}

export function GapsBanner({ gaps }: { gaps: Gaps | null | undefined }) {
  const { t } = useT();
  const theme = useTheme();
  if (!gaps || (!gaps.openTasks.length && !gaps.missingAfterPhotos.length)) return null;
  const rooms = [...new Set([...gaps.openTasks.map((g) => g.room), ...gaps.missingAfterPhotos])];
  return (
    <View style={{ backgroundColor: theme.dark ? "#3A2A0B" : "#FEF3C7", borderRadius: 18, padding: 14, gap: 4 }}>
      <T variant="bodyS" style={{ color: theme.dark ? "#FCD34D" : "#92400E", fontWeight: "700" }}>
        {t("gaps.summary", { tasks: gaps.openTasks.length, photos: gaps.missingAfterPhotos.length })}
      </T>
      <T variant="bodyS" style={{ color: theme.dark ? "#FCD34D" : "#92400E" }}>{t("gaps.rooms", { rooms: rooms.map((r) => (r === "any room" ? t("gaps.anyRoom") : r)).join(", ") })}</T>
    </View>
  );
}

export { OutlineButton };
