import { useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { api } from "../auth";
import { useLocale } from "../locale";
import { AuthCard } from "./AuthCard";
import { PasswordInput } from "../components/Field";

const MIN_PASSWORD = 10;

export function ResetPasswordPage() {
  const { t, err } = useLocale();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const token = params.get("token") ?? "";
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (password.length < MIN_PASSWORD) return setError(t("admin.reset.tooShort"));
    if (password !== confirm) return setError(t("admin.reset.mismatch"));
    setBusy(true);
    try {
      await api.adminResetPassword({ token, password });
      setDone(true);
    } catch (e) {
      setError(err(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthCard title={t("admin.reset.title")}>
      {done ? (
        <>
          <p className="muted">{t("admin.reset.done")}</p>
          <button className="btn primary" onClick={() => navigate("/login", { replace: true })}>
            {t("admin.forgot.backToLogin")}
          </button>
        </>
      ) : (
        <form onSubmit={onSubmit} className="stack">
          <label className="field">
            <span className="label">{t("admin.reset.password")}</span>
            <PasswordInput autoComplete="new-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
          </label>
          <label className="field">
            <span className="label">{t("admin.reset.confirm")}</span>
            <PasswordInput autoComplete="new-password" required value={confirm} onChange={(e) => setConfirm(e.target.value)} />
          </label>
          {error && <p className="error" role="alert">{error}</p>}
          <button className="btn primary" disabled={busy || !token}>
            {busy ? t("common.loading") : t("admin.reset.submit")}
          </button>
          <Link to="/login" className="link">{t("admin.forgot.backToLogin")}</Link>
        </form>
      )}
    </AuthCard>
  );
}
