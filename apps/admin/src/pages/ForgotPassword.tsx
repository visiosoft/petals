import { useState, type FormEvent } from "react";
import { Link } from "react-router";
import { api } from "../auth";
import { useLocale } from "../locale";
import { AuthCard } from "./AuthCard";

export function ForgotPasswordPage() {
  const { t, err } = useLocale();
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api.adminForgotPassword({ email });
      setSent(true);
    } catch (e) {
      setError(err(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthCard title={t("admin.forgot.title")} subtitle={sent ? undefined : t("admin.forgot.subtitle")}>
      {sent ? (
        <p className="muted">{t("admin.forgot.sent")}</p>
      ) : (
        <form onSubmit={onSubmit} className="stack">
          <label className="field">
            <span className="label">{t("admin.login.email")}</span>
            <input type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
          {error && <p className="error" role="alert">{error}</p>}
          <button className="btn primary" disabled={busy}>
            {busy ? t("common.loading") : t("admin.forgot.submit")}
          </button>
        </form>
      )}
      <Link to="/login" className="link">{t("admin.forgot.backToLogin")}</Link>
    </AuthCard>
  );
}
