import type { MessageKey } from "@petals/i18n";

/** Admin side navigation, in the order shown in the design. `badge` = a count shown next to the item. */
export interface NavItem {
  path: string;
  label: MessageKey;
  badge?: "applications" | "support";
}

export const NAV: NavItem[] = [
  { path: "/", label: "admin.nav.overview" },
  { path: "/live", label: "admin.nav.liveOps" },
  { path: "/bookings", label: "admin.nav.bookings" },
  { path: "/dispatch", label: "admin.nav.dispatch" },
  { path: "/partners", label: "admin.nav.partners", badge: "applications" },
  { path: "/customers", label: "admin.nav.customers" },
  { path: "/pricing", label: "admin.nav.pricing" },
  { path: "/promotions", label: "admin.nav.promotions" },
  { path: "/finance", label: "admin.nav.finance" },
  { path: "/support", label: "admin.nav.support", badge: "support" },
  { path: "/reports", label: "admin.nav.reports" },
  { path: "/settings", label: "admin.nav.settings" },
];
