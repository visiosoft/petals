import { router, useLocalSearchParams } from "expo-router";
import { useT } from "../../../lib/i18n";
import { useJob } from "../../../hooks/useJob";
import { Loader } from "../../../components/common";
import { EmptyState } from "../../../components/EmptyState";
import { PillButton } from "../../../components/ui";
import { JobFrame } from "../../../components/job/JobFrame";
import { ArrivedView, DetailView, DoneView, OnTheWayView, WorkView } from "../../../components/job/Views";

/** One job; the screen follows the job through its stages (detail → on the way → check-in → photos → checklist → done). */
export default function JobScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useT();
  const { job, error, loading, reload, removed, apply, setJob } = useJob(id);

  if (removed) {
    return (
      <JobFrame title={t("job.title")}>
        <EmptyState title={t("job.removedTitle")} body={t("job.removedBody")} action={<PillButton label={t("done.home")} icon="home" onPress={() => router.replace("/home")} />} />
      </JobFrame>
    );
  }

  const onGaps = (gaps: NonNullable<typeof job>["gaps"]) => setJob((j) => (j ? { ...j, gaps } : j));
  const status = job?.status;
  const mine = job?.myAssignment;

  if (!job || !mine) {
    return (
      <JobFrame title={t("job.title")}>
        <Loader loading={loading} error={error} onRetry={() => void reload()} hasData={false}>
          <></>
        </Loader>
      </JobFrame>
    );
  }

  if (status === "cancelled") {
    return (
      <JobFrame title={`#${job.ref}`} subtitle={job.customer.name} status={job.status}>
        <EmptyState title={t("job.cancelledTitle")} body={t("job.cancelledBody")} />
      </JobFrame>
    );
  }
  if (status === "rescheduled" || status === "confirmed" || status === "requested") {
    return (
      <JobFrame title={`#${job.ref}`} subtitle={job.customer.name} status={job.status}>
        <EmptyState title={t("job.notReadyTitle")} body={t("job.notReadyBody")} />
      </JobFrame>
    );
  }
  if (["completed", "closed", "disputed"].includes(job.status)) return <DoneView job={job} />;
  if (status === "in_progress") return mine.completedAt ? <DoneView job={job} /> : <WorkView job={job} apply={apply} onGaps={onGaps} />;
  if (status === "arrived" || mine.checkedInAt) return <ArrivedView job={job} apply={apply} onGaps={onGaps} />;
  if (status === "on_the_way" || mine.startedTripAt) return <OnTheWayView job={job} apply={apply} />;
  return <DetailView job={job} apply={apply} />;
}
