import { useEffect, useState, type FormEvent } from "react";
import { Navigate, useLocation, useNavigate } from "react-router";
import QRCode from "qrcode";
import type { AdminLoginResult } from "@petals/api-client";
import { api, useAuth } from "../auth";
import { useLocale } from "../locale";
import { AuthCard } from "./AuthCard";

export function TwoFactorPage() {
  const { t, err } = useLocale();
  const { completeSignIn } = useAuth();
  const navigate = useNavigate();
  const state = useLocation().state as (Exclude<AdminLoginResult, { step: "done" }> & { email: string }) | null;
  const [code, setCode] = useState("");
  const [qr, setQr] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const setup = state?.step === "2fa_setup" ? state : null;
  useEffect(() => {
    if (setup) void QRCode.toDataURL(setup.otpauthUrl, { margin: 1, width: 200 }).then(setQr);
  }, [setup?.otpauthUrl]);

  if (!state) return <Navigate to="/login" replace />;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      completeSignIn(await api.adminVerify2fa({ challengeToken: state!.challengeToken, code }));
      navigate("/", { replace: true });
    } catch (e) {
      const message = err(e);
      setError(message);
      setCode("");
      if ((e as { code?: string }).code === "challenge_expired") setTimeout(() => navigate("/login", { replace: true }), 1500);
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthCard
      title={setup ? t("admin.2fa.setupTitle") : t("admin.2fa.title")}
      subtitle={setup ? t("admin.2fa.setupSubtitle") : t("admin.2fa.subtitle")}
    >
      {setup && (
        <div className="qr">
          {qr ? <img src={qr} alt="QR code" width={200} height={200} /> : <div className="qr-placeholder" />}
          <p className="small muted">{t("admin.2fa.secret")}</p>
          <code className="secret">{setup.secret.match(/.{1,4}/g)?.join(" ")}</code>
        </div>
      )}
      <form onSubmit={onSubmit} className="stack">
        <label className="field">
          <span className="label">{t("auth.otp.label")}</span>
          <input
            className="otp"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="\d{6}"
            maxLength={6}
            required
            autoFocus
           
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
          />
        </label>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="btn primary" disabled={busy || code.length !== 6}>
          {busy ? t("common.loading") : t("admin.2fa.submit")}
        </button>
      </form>
    </AuthCard>
  );
}
