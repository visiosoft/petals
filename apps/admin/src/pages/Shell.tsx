import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router";
import type { MessageKey } from "@petals/i18n";
import { useAuth, api } from "../auth";
import { useLocale } from "../locale";
import { NAV_FOOTER, NAV_GROUPS, type NavItem } from "../nav";
import { useApi, useInterval } from "../hooks";
import { closeRealtime, useRealtime } from "../realtime";
import { useT } from "../strings";
import type { Overview } from "../api/types";
import { Icon } from "../components/Icon";
import { Menu, MenuItem, MenuSeparator } from "../components/Menu";
import { Avatar } from "../components/ui";

/** Sidebar counts come from the overview endpoint (partner applications, open support issues, live alerts). */
function useBadges() {
  const { data, reload } = useApi<Pick<Overview, "partnerApplications" | "support" | "needsAttention">>("/v1/admin/overview");
  useInterval(() => void reload(), 60_000);
  useRealtime({ alert: () => void reload(), "alert.resolved": () => void reload() });
  return { applications: data?.partnerApplications ?? 0, support: data?.support.open ?? 0, alerts: data?.needsAttention.length ?? 0 };
}

const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/i.test(navigator.platform);

export function Shell() {
  const { user, signOut } = useAuth();
  const { t, locale, toggle } = useLocale();
  const tr = useT();
  const navigate = useNavigate();
  const location = useLocation();
  const badges = useBadges();
  const [menuOpen, setMenuOpen] = useState(false);
  const [query, setQuery] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);
  const displayName = user?.name ?? user?.email ?? "?";

  // Ctrl/⌘+K focuses the global search.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        searchRef.current?.focus();
        searchRef.current?.select();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Close the stacked menu after navigating.
  useEffect(() => setMenuOpen(false), [location.pathname]);

  // Bookings (which covers customers) first; partners when no booking matches.
  async function submitSearch(e: FormEvent) {
    e.preventDefault();
    const q = query.trim();
    searchRef.current?.blur();
    if (!q) return navigate("/bookings");
    const param = `q=${encodeURIComponent(q)}`;
    const [bookings, partners] = await Promise.all([
      api.get<{ total: number }>(`/v1/admin/bookings?${param}`).catch(() => null),
      api.get<unknown[]>(`/v1/admin/partners?filter=all&${param}`).catch(() => []),
    ]);
    navigate(bookings?.total === 0 && partners.length ? `/partners?${param}` : `/bookings?${param}`);
  }

  function logout() {
    closeRealtime();
    void signOut();
  }

  function item(n: NavItem) {
    const count = n.badge ? badges[n.badge] : 0;
    return (
      <NavLink key={n.path} to={n.path} end={n.path === "/"} className={({ isActive }) => (isActive ? "on" : undefined)} title={t(n.label)}>
        <Icon name={n.icon} size={18} />
        <span className="nav-label">{t(n.label)}</span>
        {count > 0 && <span className={`nav-badge${n.badge === "support" ? " bad" : ""}`}>{count}</span>}
      </NavLink>
    );
  }

  return (
    <div className="app">
      <header className="topbar">
        <button type="button" className="icon-btn menu-toggle" onClick={() => setMenuOpen((o) => !o)} aria-label={tr("ui.menu")} aria-expanded={menuOpen}>
          <Icon name={menuOpen ? "x" : "menu"} />
        </button>
        <Link to="/" className="brand">
          <img src="/favicon.svg" alt="" width={30} height={30} />
          <span className="brand-name">PETALS</span>
          <span className="brand-sub">✦ {tr("ui.workspaceSub")}</span>
        </Link>
        <form className="search-box" role="search" onSubmit={submitSearch}>
          <Icon name="search" size={18} />
          <input ref={searchRef} type="search" value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => e.key === "Escape" && searchRef.current?.blur()} placeholder={tr("ui.searchBox")} aria-label={tr("ui.searchAria")} />
          <kbd className="kbd" aria-hidden>
            {isMac ? "⌘ K" : "Ctrl K"}
          </kbd>
        </form>
        <span className="grow" />
        <span className="topbar-date">{new Date().toLocaleDateString(locale === "es" ? "es-US" : "en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric" })}</span>
        <button type="button" className="btn ghost small lang-btn" onClick={toggle} aria-label={t("common.switchLanguage")} title={t("common.switchLanguage")}>
          <Icon name="globe" size={16} />
          {locale.toUpperCase()}
        </button>
        <Menu
          label={tr("ui.account")}
          triggerClassName="user-btn"
          trigger={
            <>
              <Avatar name={displayName} size={34} />
              <span className="user-meta">
                <span className="user-name">{displayName}</span>
                {user?.adminRole && <span className="user-role">{t(`admin.role.${user.adminRole}` as MessageKey)}</span>}
              </span>
              <Icon name="chevron-down" size={16} />
            </>
          }
        >
          <div className="menu-head">
            <div className="strong">{displayName}</div>
            {user?.email && user.name && <div className="hint">{user.email}</div>}
            {user?.adminRole && <div className="hint">{tr("shell.roleLabel", { role: t(`admin.role.${user.adminRole}` as MessageKey) })}</div>}
          </div>
          <MenuItem icon="settings" onClick={() => navigate("/settings")}>
            {t("admin.nav.settings")}
          </MenuItem>
          <MenuItem icon="globe" onClick={toggle}>
            {t("common.switchLanguage")}
          </MenuItem>
          <MenuSeparator />
          <MenuItem icon="log-out" onClick={logout} danger>
            {t("common.signOut")}
          </MenuItem>
        </Menu>
      </header>
      <div className="app-body">
        <aside className={`side${menuOpen ? " open" : ""}`}>
          <nav className="nav" aria-label="Main">
          <Link to="/live" className="nav-updates" title={tr("ui.updates")}>
            <Icon name="bell" size={18} />
            <span className="nav-label">{tr("ui.updates")}</span>
            {badges.alerts > 0 && <span className="nav-badge alert">{badges.alerts}</span>}
          </Link>
          {NAV_GROUPS.map((g) => (
            <div key={g.label} className="nav-group">
              <div className="nav-group-label">{tr(g.label)}</div>
              {g.items.map(item)}
            </div>
          ))}
          </nav>

          <div className="nav nav-foot">{NAV_FOOTER.map(item)}</div>
        </aside>
        {menuOpen && <div className="side-scrim" onClick={() => setMenuOpen(false)} aria-hidden />}
        <div className="main">
          <main className="content">
            <Outlet />
          </main>
        </div>
      </div>
    </div>
  );
}
