import type { MessageKey } from "@petals/i18n";

/** Admin side navigation, in the order shown in the design. `phase` = when the screen gets built. */
export interface NavItem {
  path: string;
  label: MessageKey;
  phase: number;
}

export const NAV: NavItem[] = [
  { path: "/", label: "admin.nav.overview", phase: 0 },
  { path: "/live", label: "admin.nav.liveOps", phase: 3 },
  { path: "/bookings", label: "admin.nav.bookings", phase: 1 },
  { path: "/dispatch", label: "admin.nav.dispatch", phase: 2 },
  { path: "/partners", label: "admin.nav.partners", phase: 2 },
  { path: "/customers", label: "admin.nav.customers", phase: 1 },
  { path: "/pricing", label: "admin.nav.pricing", phase: 1 },
  { path: "/promotions", label: "admin.nav.promotions", phase: 4 },
  { path: "/finance", label: "admin.nav.finance", phase: 4 },
  { path: "/support", label: "admin.nav.support", phase: 4 },
  { path: "/reports", label: "admin.nav.reports", phase: 5 },
  { path: "/settings", label: "admin.nav.settings", phase: 1 },
];
