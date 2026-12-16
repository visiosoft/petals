import { useState, type FormEvent } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { Link } from "react-router";
import { api, useAuth } from "../auth";
import { useLocale } from "../locale";
import type { MessageKey } from "@petals/i18n";
import { AuthCard } from "./AuthCard";
import { PasswordInput } from "../components/Field";

const GOOGLE_ERROR_KEY: Record<string, MessageKey> = {
  invalid_state: "error.google_invalid_state",
  exchange_failed: "error.google_exchange_failed",
  no_account: "error.google_no_account",
};

export function LoginPage() {
  const { t, err } = useLocale();
  const navigate = useNavigate();
  const { completeSignIn } = useAuth();
  const [params] = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const googleError = params.get("google");
  const [error, setError] = useState<string | null>(googleError ? t(GOOGLE_ERROR_KEY[googleError] ?? "error.google_exchange_failed") : null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const result = await api.adminLogin({ email, password });
      if (result.step === "done") {
        completeSignIn(result);
        navigate("/", { replace: true });
      } else navigate("/login/2fa", { state: { ...result, email } });
    } catch (e) {
      setError(err(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthCard title={t("admin.login.title")}>
      <form onSubmit={onSubmit} className="stack">
        <label className="field">
          <span className="label">{t("admin.login.email")}</span>
          <input type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <label className="field">
          <span className="label">{t("admin.login.password")}</span>
          <PasswordInput autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="btn primary" disabled={busy}>
          {busy ? t("common.loading") : t("admin.login.submit")}
        </button>
        <Link to="/forgot-password" className="link">{t("admin.login.forgot")}</Link>
      </form>
      <div className="divider">{t("admin.login.orDivider")}</div>
      <a className="btn secondary google-btn" href={`${import.meta.env.VITE_API_URL ?? ""}/v1/admin/auth/google/start`}>
        <GoogleIcon /> {t("admin.login.google")}
      </a>
    </AuthCard>
  );
}

function GoogleIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3c-1.6 4.7-6 8-11.3 8-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.1 8 3l5.7-5.7C34.6 6.1 29.6 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.7-.4-3.5z" />
      <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.6 15.6 18.9 13 24 13c3.1 0 5.8 1.1 8 3l5.7-5.7C34.6 6.1 29.6 4 24 4c-7.5 0-14 4.2-17.7 10.7z" />
      <path fill="#4CAF50" d="M24 44c5.5 0 10.4-1.9 14.2-5.1l-6.6-5.6C29.6 35.1 26.9 36 24 36c-5.3 0-9.7-3.3-11.3-8l-6.6 5.1C9.9 39.7 16.4 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.1-4 5.5l6.6 5.6C40.8 36.3 44 30.6 44 24c0-1.3-.1-2.7-.4-3.5z" />
    </svg>
  );
}
