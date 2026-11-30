import { NavLink, Outlet } from "react-router";
import type { MessageKey } from "@petals/i18n";
import { useAuth } from "../auth";
import { useLocale } from "../locale";
import { NAV } from "../nav";

export function Shell() {
  const { user, signOut } = useAuth();
  const { t, toggle } = useLocale();
  const initials = (user?.name ?? user?.email ?? "?").split(/\s+/).map((p) => p[0]).join("").slice(0, 2).toUpperCase();

  return (
    <div className="app">
      <aside className="side">
        <div className="brand">
          <img src="/favicon.svg" alt="" width={28} height={28} />
          <span>Petals Admin</span>
        </div>
        <nav className="nav" aria-label="Main">
          {NAV.map((n) => (
            <NavLink key={n.path} to={n.path} end={n.path === "/"} className={({ isActive }) => (isActive ? "on" : undefined)}>
              <span>{t(n.label)}</span>
              {n.phase > 0 && <span className="phase">P{n.phase}</span>}
            </NavLink>
          ))}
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
          <button className="btn secondary small" onClick={() => void signOut()}>{t("common.signOut")}</button>
        </header>
        <Outlet />
      </div>
    </div>
  );
}
