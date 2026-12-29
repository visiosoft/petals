import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Navigate, Route, Routes } from "react-router";
import { cssVariables } from "@petals/tokens";
import { AuthProvider, useAuth } from "./auth";
import { LocaleProvider, useLocale } from "./locale";
import { LoginPage } from "./pages/Login";
import { TwoFactorPage } from "./pages/TwoFactor";
import { ForgotPasswordPage } from "./pages/ForgotPassword";
import { ResetPasswordPage } from "./pages/ResetPassword";
import { Shell } from "./pages/Shell";
import { OverviewPage } from "./pages/Overview";
import { LiveOpsPage } from "./pages/LiveOps";
import { DispatchPage } from "./pages/Dispatch";
import { BookingsPage } from "./pages/bookings/BookingsList";
import { BookingDetailPage } from "./pages/bookings/BookingDetail";
import { PhoneBookingPage } from "./pages/bookings/PhoneBooking";
import { PartnersPage } from "./pages/partners/PartnersList";
import { PartnerDetailPage } from "./pages/partners/PartnerDetail";
import { PartnerReviewPage } from "./pages/partners/PartnerReview";
import { CustomersPage } from "./pages/customers/Customers";
import { BusinessDetailPage } from "./pages/customers/BusinessDetail";
import { PricingPage } from "./pages/Pricing";
import { PromotionsPage } from "./pages/Promotions";
import { AffiliatesPage } from "./pages/Affiliates";
import { SettingsPage } from "./pages/Settings";
import { FinancePage } from "./pages/Finance";
import { SupportPage } from "./pages/Support";
import { ReportsPage } from "./pages/Reports";
import { ConsultationsPage } from "./pages/Consultations";
import "./styles.css";
import "./admin.css";
import "./theme.css";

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
            <Route path="/forgot-password" element={<PublicOnly><ForgotPasswordPage /></PublicOnly>} />
            <Route path="/reset-password" element={<PublicOnly><ResetPasswordPage /></PublicOnly>} />
            <Route element={<Protected><Shell /></Protected>}>
              <Route index element={<OverviewPage />} />
              <Route path="live" element={<LiveOpsPage />} />
              <Route path="dispatch" element={<DispatchPage />} />
              <Route path="bookings" element={<BookingsPage />} />
              <Route path="bookings/new" element={<PhoneBookingPage />} />
              <Route path="bookings/:id" element={<BookingDetailPage />} />
              <Route path="consultations" element={<ConsultationsPage />} />
              <Route path="partners" element={<PartnersPage />} />
              <Route path="partners/:id" element={<PartnerDetailPage />} />
              <Route path="partners/:id/review" element={<PartnerReviewPage />} />
              <Route path="customers" element={<CustomersPage />} />
              <Route path="customers/business/:id" element={<BusinessDetailPage />} />
              <Route path="pricing" element={<PricingPage />} />
              <Route path="promotions" element={<PromotionsPage />} />
              <Route path="affiliates" element={<AffiliatesPage />} />
              <Route path="finance" element={<FinancePage />} />
              <Route path="support" element={<SupportPage />} />
              <Route path="support/:id" element={<SupportPage />} />
              <Route path="reports" element={<ReportsPage />} />
              <Route path="settings" element={<SettingsPage />} />
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </LocaleProvider>
  </StrictMode>,
);
