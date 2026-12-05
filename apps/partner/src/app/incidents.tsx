import { router } from "expo-router";
import { Screen, T } from "@petals/mobile";
import { useT } from "../lib/i18n";
import { useApi } from "../hooks/useApi";
import type { Incident } from "../lib/types";
import { Loader, TopBar } from "../components/common";
import { EmptyState } from "../components/EmptyState";
import { Card, PillButton, StatusPill } from "../components/ui";

/** Reports and questions sent to Petals, with their status. */
export default function Incidents() {
  const tx = useT();
  const { t } = tx;
  const { data, error, loading, reload } = useApi<Incident[]>("/v1/partner/incidents");
  const tone = { open: "info", waiting_customer: "warning", escalated: "warning", resolved: "success" } as const;
  return (
    <Screen footer={<PillButton icon="add" label={t("incident.report")} onPress={() => router.push("/incident-new")} />}>
      <TopBar title={t("profile.incidents")} onBack={() => router.back()} sos={false} />
      <Loader loading={loading} error={error} onRetry={() => void reload()} hasData={!!data}>
        {data?.length ? (
          data.map((i) => (
            <Card key={i.id}>
              <T variant="bodyS" muted>
                {i.ref}
                {i.bookingRef ? ` · #${i.bookingRef}` : ""} · {tx.dt(i.createdAt)}
              </T>
              <T>{i.description}</T>
              <StatusPill tone={tone[i.status]} label={t(`incident.status.${i.status}`)} />
            </Card>
          ))
        ) : (
          <EmptyState icon="shield-checkmark-outline" title={t("incident.none")} body={t("incident.noneBody")} />
        )}
      </Loader>
    </Screen>
  );
}
