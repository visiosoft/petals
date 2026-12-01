import { useState } from "react";
import { View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { ErrorBanner, T, useAuth } from "@petals/mobile";
import { useT } from "../../../lib/i18n";
import { useJob } from "../../../hooks/useJob";
import type { Gaps } from "../../../lib/types";
import { Loader } from "../../../components/common";
import { GapsBanner } from "../../../components/job/RoomCard";
import { JobFrame } from "../../../components/job/JobFrame";
import { Card, IconBadge, PillButton } from "../../../components/ui";

/** "Mark as completed?" — blocked with the missing tasks/photos if any. */
export default function Complete() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, err } = useT();
  const { api } = useAuth();
  const { job, error, loading, reload } = useJob(id);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [serverGaps, setServerGaps] = useState<Gaps | null>(null);

  const gaps = serverGaps ?? job?.gaps ?? null;
  const blocked = !!gaps && (gaps.openTasks.length > 0 || gaps.missingAfterPhotos.length > 0);

  const complete = async () => {
    setBusy(true);
    setActionError(null);
    try {
      await api.post(`/v1/partner/jobs/${id}/complete`);
      router.dismissTo(`/job/${id}`);
    } catch (e) {
      const ex = e as { code?: string; details?: Gaps };
      if (ex.code === "job_incomplete" && ex.details) setServerGaps(ex.details);
      setActionError(err(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <JobFrame
      title={t("complete.title")}
      subtitle={job ? `#${job.ref}` : null}
      bookingId={id}
      footer={
        job ? (
          <>
            {!blocked ? <PillButton label={t("complete.yes")} icon="checkmark-done" onPress={() => void complete()} loading={busy} /> : null}
            <PillButton label={t("complete.back")} tone="soft" onPress={() => router.back()} />
          </>
        ) : undefined
      }
    >
      <Loader loading={loading} error={error} onRetry={() => void reload()} hasData={!!job}>
        {job ? (
          <View style={{ gap: 14 }}>
            {blocked ? (
              <>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
                  <IconBadge name="alert-circle" tone="warning" size={48} />
                  <T variant="h3" style={{ flex: 1, fontWeight: "800" }}>{t("complete.blockedTitle")}</T>
                </View>
                <GapsBanner gaps={gaps} />
                <Card>
                  {gaps!.openTasks.map((g) => <T key={g.id} muted>• {g.room}: {g.task}</T>)}
                  {gaps!.missingAfterPhotos.map((r) => <T key={r} muted>• {t("complete.afterPhoto", { room: r === "any room" ? t("gaps.anyRoom") : r })}</T>)}
                </Card>
              </>
            ) : (
              <Card style={{ alignItems: "center", padding: 24 }}>
                <IconBadge name="checkmark-done" tone="success" size={72} />
                <T variant="h3" style={{ textAlign: "center", fontWeight: "800" }}>{t("complete.ready")}</T>
                <T muted style={{ textAlign: "center" }}>{t("complete.body", { name: job.customer.name })}</T>
              </Card>
            )}
            <ErrorBanner message={actionError} />
          </View>
        ) : null}
      </Loader>
    </JobFrame>
  );
}
