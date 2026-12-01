import type { ApplicationStatus } from "../../api/types";
import { Badge } from "../../components/ui";
import { useT, type StringKey, type Tr } from "../../strings";

const DOC_TYPES = ["emirates_id_front", "emirates_id_back", "visa", "health_card", "selfie", "driving_licence", "training"] as const;

export function docLabel(tr: Tr, type: string): string {
  return (DOC_TYPES as readonly string[]).includes(type) ? tr(`pt.doc.${type}` as StringKey) : type;
}

export function tierLabel(tr: Tr, tier: string): string {
  return tier === "bronze" || tier === "silver" || tier === "gold" ? tr(`tier.${tier}`) : tier;
}

export function appLabel(tr: Tr, s: ApplicationStatus): string {
  return tr(`pt.app.${s}`);
}

/** Account status, or the application status while not yet approved. */
export function PartnerStatusBadge({ status, application, online }: { status: "active" | "pending" | "suspended"; application: ApplicationStatus; online?: boolean }) {
  const tr = useT();
  if (status === "suspended") return <Badge tone="bad">{tr("pt.suspended")}</Badge>;
  if (application !== "approved") {
    const tone = application === "submitted" ? "warn" : application === "rejected" ? "bad" : application === "changes_requested" ? "info" : "neutral";
    return <Badge tone={tone}>{appLabel(tr, application)}</Badge>;
  }
  return (
    <Badge tone="ok" dot={online}>
      {online ? `${tr("pt.activeLabel")} · ${tr("pt.online")}` : tr("pt.activeLabel")}
    </Badge>
  );
}

export function isImageUrl(url: string): boolean {
  return !/\.pdf(\?|$)/i.test(url);
}
