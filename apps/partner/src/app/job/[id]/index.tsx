import { router, useLocalSearchParams } from "expo-router";
import { View } from "react-native";
import { Button, Empty, Screen } from "@petals/mobile";
import { useT } from "../../../lib/i18n";
import { useJob } from "../../../hooks/useJob";
import { Loader, TopBar } from "../../../components/common";
import { ArrivedView, DetailView, DoneView, OnTheWayView, WorkView } from "../../../components/job/Views";

/** One job; the screen follows the job through its stages (detail → on the way → check-in → photos → checklist → done). */
export default function JobScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useT();
  const { job, error, loading, reload, removed, apply, setJob } = useJob(id);
  const back = () => (router.canGoBack() ? router.back() : router.replace("/home"));

  if (removed) {
    return (
      <Screen>
        <TopBar title={t("job.title")} onBack={back} />
        <Empty title={t("job.removedTitle")} body={t("job.removedBody")} action={<Button label={t("done.home")} onPress={() => router.replace("/home")} />} />
      </Screen>
    );
  }

  const onGaps = (gaps: NonNullable<typeof job>["gaps"]) => setJob((j) => (j ? { ...j, gaps } : j));
  const status = job?.status;
  const mine = job?.myAssignment;
  const live = !!status && ["on_the_way", "arrived", "in_progress"].includes(status);

  return (
    <Screen>
      <TopBar title={job ? `#${job.ref}` : t("job.title")} subtitle={job?.customer.name} onBack={back} bookingId={live ? id : null} />
      <Loader loading={loading} error={error} onRetry={() => void reload()} hasData={!!job}>
        {job && mine ? (
          status === "cancelled" ? (
            <Empty title={t("job.cancelledTitle")} body={t("job.cancelledBody")} />
          ) : status === "rescheduled" || status === "confirmed" || status === "requested" ? (
            <Empty title={t("job.notReadyTitle")} body={t("job.notReadyBody")} />
          ) : ["completed", "closed", "disputed"].includes(job.status) ? (
            <DoneView job={job} />
          ) : status === "in_progress" ? (
            mine.completedAt ? <DoneView job={job} /> : <WorkView job={job} apply={apply} onGaps={onGaps} />
          ) : status === "arrived" || mine.checkedInAt ? (
            <ArrivedView job={job} apply={apply} onGaps={onGaps} />
          ) : status === "on_the_way" || mine.startedTripAt ? (
            <OnTheWayView job={job} apply={apply} />
          ) : (
            <DetailView job={job} apply={apply} />
          )
        ) : (
          <View />
        )}
      </Loader>
    </Screen>
  );
}
