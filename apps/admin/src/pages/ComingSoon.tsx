import type { NavItem } from "../nav";
import { useLocale } from "../locale";

export function ComingSoonPage({ item }: { item: NavItem }) {
  const { t } = useLocale();
  return (
    <div className="page">
      <h1 className="h1">{t(item.label)}</h1>
      <div className="card empty">
        <div className="empty-dot" aria-hidden />
        <p className="muted">{t("admin.comingIn", { phase: item.phase })}</p>
      </div>
    </div>
  );
}
