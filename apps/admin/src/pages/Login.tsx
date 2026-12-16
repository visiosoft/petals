import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router";
import { Link } from "react-router";
import { api, useAuth } from "../auth";
import { useLocale } from "../locale";
import { AuthCard } from "./AuthCard";
import { PasswordInput } from "../components/Field";

export function LoginPage() {
  const { t, err } = useLocale();
  const navigate = useNavigate();
  const { completeSignIn } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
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
    </AuthCard>
  );
}
