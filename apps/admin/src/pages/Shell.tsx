import { NavLink, Outlet } from "react-router";
import type { MessageKey } from "@petals/i18n";
import { useAuth } from "../auth";
import { useLocale } from "../locale";
import { NAV } from "../nav";
import { useApi, useInterval } from "../hooks";
import { closeRealtime, useRealtime } from "../realtime";
import type { Overview } from "../api/types";

/** Sidebar counts come from the overview endpoint (partner applications, open support issues). */
function useBadges() {
  const { data, reload } = useApi<Pick<Overview, "partnerApplications" | "support">>("/v1/admin/overview");
  useInterval(() => void reload(), 60_000);
  useRealtime({ alert: () => void reload(), "alert.resolved": () => void reload() });
  return { applications: data?.partnerApplications ?? 0, support: data?.support.open ?? 0 };
}

export function Shell() {
  const { user, signOut } = useAuth();
  const { t, toggle } = useLocale();
  const badges = useBadges();
  const initials = (user?.name ?? user?.email ?? "?").split(/\s+/).map((p) => p[0]).join("").slice(0, 2).toUpperCase();

  return (
    <div className="app">
      <aside className="side">
        <div className="brand">
          <img src="/favicon.svg" alt="" width={28} height={28} />
          <span>Petals Admin</span>
        </div>
        <nav className="nav" aria-label="Main">
          {NAV.map((n) => {
            const count = n.badge ? badges[n.badge] : 0;
            return (
              <NavLink key={n.path} to={n.path} end={n.path === "/"} className={({ isActive }) => (isActive ? "on" : undefined)}>
                <span>{t(n.label)}</span>
                {count > 0 && <span className={`nav-badge${n.badge === "support" ? " bad" : ""}`}>{count}</span>}
              </NavLink>
            );
          })}
        </nav>
        <div className="me">
          <span className="avatar">{initials}</span>
          <div>
            <div className="me-name">{user?.name ?? user?.email}</div>
            {user?.adminRole && <div className="small muted">{t(`admin.role.${user.adminRole}` as MessageKey)}</div>}
          </div>
        </div>
      </aside>
      <div className="main">
        <header className="topbar">
          <button className="btn ghost small" onClick={toggle}>{t("common.switchLanguage")}</button>
          <button
            className="btn secondary small"
            onClick={() => {
              closeRealtime();
              void signOut();
            }}
          >
            {t("common.signOut")}
          </button>
        </header>
        <Outlet />
      </div>
    </div>
  );
}

