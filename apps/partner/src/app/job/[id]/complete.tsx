import { useState } from "react";
import { View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { Button, ErrorBanner, Screen, T, useAuth } from "@petals/mobile";
import { useT } from "../../../lib/i18n";
import { useJob } from "../../../hooks/useJob";
import type { Gaps } from "../../../lib/types";
import { Loader, OutlineButton, TopBar } from "../../../components/common";
import { GapsBanner } from "../../../components/job/RoomCard";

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
    <Screen
      footer={
        job ? (
          <>
            {!blocked ? <Button label={t("complete.yes")} onPress={() => void complete()} loading={busy} /> : null}
            <OutlineButton label={t("complete.back")} onPress={() => router.back()} />
          </>
        ) : null
      }
    >
      <TopBar title={t("complete.title")} subtitle={job ? `#${job.ref}` : null} onBack={() => router.back()} bookingId={id} />
      <Loader loading={loading} error={error} onRetry={() => void reload()} hasData={!!job}>
        {job ? (
          <View style={{ gap: 14 }}>
            {blocked ? (
              <>
                <T variant="h3">{t("complete.blockedTitle")}</T>
                <GapsBanner gaps={gaps} />
                {gaps!.openTasks.map((g) => <T key={g.id} muted>• {g.room}: {g.task}</T>)}
                {gaps!.missingAfterPhotos.map((r) => <T key={r} muted>• {t("complete.afterPhoto", { room: r === "any room" ? t("gaps.anyRoom") : r })}</T>)}
              </>
            ) : (
              <>
                <T variant="h3">{t("complete.ready")}</T>
                <T muted>{t("complete.body", { name: job.customer.name })}</T>
              </>
            )}
            <ErrorBanner message={actionError} />
          </View>
        ) : null}
      </Loader>
    </Screen>
  );
}
