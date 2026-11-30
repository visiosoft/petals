import type { ReactNode } from "react";
import { useLocale } from "../locale";

export function AuthCard({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  const { t, toggle } = useLocale();
  return (
    <main className="auth">
      <div className="auth-top">
        <div className="brand">
          <img src="/favicon.svg" alt="" width={28} height={28} />
          <span>{t("app.name")}</span>
        </div>
        <button className="btn ghost small" onClick={toggle}>{t("common.switchLanguage")}</button>
      </div>
      <section className="card auth-card">
        <h1 className="h2">{title}</h1>
        {subtitle && <p className="muted">{subtitle}</p>}
        {children}
      </section>
    </main>
  );
}
