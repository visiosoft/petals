import { useEffect, useState } from "react";
import { api, useAuth } from "../auth";
import { useLocale } from "../locale";

export function OverviewPage() {
  const { t } = useLocale();
  const { user } = useAuth();
  const [health, setHealth] = useState<{ ok: boolean; db: string; sms: string } | null>(null);

  useEffect(() => {
    api.health().then(setHealth).catch(() => setHealth({ ok: false, db: "?", sms: "?" }));
  }, []);

  return (
    <div className="page">
      <h1 className="h1">{t("admin.overview.title")}</h1>
      <p className="muted">{t("home.welcome", { name: user?.name ? `, ${user.name}` : "" })}</p>
      <div className="card stack">
        <p>{t("admin.overview.phase0")}</p>
        {health && (
          <dl className="kv">
            <dt>API</dt>
            <dd><span className={`badge ${health.ok ? "ok" : "bad"}`}>{health.ok ? "Healthy" : "Down"}</span></dd>
            <dt>Database</dt>
            <dd>{health.db}</dd>
            <dt>SMS</dt>
            <dd>{health.sms}</dd>
          </dl>
        )}
      </div>
    </div>
  );
}
