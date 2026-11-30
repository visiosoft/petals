import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Navigate, Route, Routes } from "react-router";
import { cssVariables } from "@petals/tokens";
import { AuthProvider, useAuth } from "./auth";
import { LocaleProvider, useLocale } from "./locale";
import { LoginPage } from "./pages/Login";
import { TwoFactorPage } from "./pages/TwoFactor";
import { Shell } from "./pages/Shell";
import { OverviewPage } from "./pages/Overview";
import { ComingSoonPage } from "./pages/ComingSoon";
import { NAV } from "./nav";
import "./styles.css";

// Design tokens → CSS variables (var(--color-primary-700) etc.)
const tokenStyle = document.createElement("style");
tokenStyle.textContent = cssVariables();
document.head.appendChild(tokenStyle);

function Protected({ children }: { children: React.ReactNode }) {
  const { status } = useAuth();
  const { t } = useLocale();
  if (status === "loading") return <div className="center muted">{t("common.loading")}</div>;
  if (status === "signedOut") return <Navigate to="/login" replace />;
  return <>{children}</>;
}

function PublicOnly({ children }: { children: React.ReactNode }) {
  const { status } = useAuth();
  if (status === "signedIn") return <Navigate to="/" replace />;
  return <>{children}</>;
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <LocaleProvider>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/login" element={<PublicOnly><LoginPage /></PublicOnly>} />
            <Route path="/login/2fa" element={<PublicOnly><TwoFactorPage /></PublicOnly>} />
            <Route element={<Protected><Shell /></Protected>}>
              <Route index element={<OverviewPage />} />
              {NAV.filter((n) => n.path !== "/").map((n) => (
                <Route key={n.path} path={n.path} element={<ComingSoonPage item={n} />} />
              ))}
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </LocaleProvider>
  </StrictMode>,
);
