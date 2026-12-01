import { router } from "expo-router";
import { Screen, T } from "@petals/mobile";
import { useT } from "../lib/i18n";
import { usePartner } from "../lib/partner";
import { Banner, TopBar } from "../components/common";
import { DocumentCard } from "../components/DocumentCard";
import type { DocumentType } from "../lib/types";

const TYPES: DocumentType[] = ["emirates_id_front", "emirates_id_back", "visa", "health_card"];

/** Documents with expiry and reminders; upload a new one any time. */
export default function Documents() {
  const { t } = useT();
  const { me, setMe } = usePartner();
  if (!me) return null;
  const find = (type: DocumentType) => me.documents.find((d) => d.type === type);
  const soon = me.documents.filter((d) => d.daysLeft != null && d.daysLeft <= 30 && d.status !== "rejected").sort((a, b) => a.daysLeft! - b.daysLeft!);
  const first = soon[0];
  const docName = (type: DocumentType) => t(`doc.${type}`);

  return (
    <Screen>
      <TopBar title={t("docs.myDocuments")} onBack={() => router.back()} sos={false} />
      {first ? (
        <Banner
          tone={first.daysLeft! < 0 ? "error" : "warning"}
          text={first.daysLeft! < 0 ? t("home.docExpired", { doc: docName(first.type) }) : t("docs.expiringBanner", { doc: docName(first.type), n: first.daysLeft! })}
        />
      ) : null}
      {TYPES.map((type) => <DocumentCard key={`${type}-${find(type)?.id ?? "none"}`} type={type} doc={find(type)} onSaved={setMe} />)}
      <DocumentCard key={`driving-${find("driving_licence")?.id ?? "none"}`} type="driving_licence" doc={find("driving_licence")} onSaved={setMe} optional forceExpiry />
      <T variant="bodyS" muted>{t("docs.reminders")}</T>
    </Screen>
  );
}
