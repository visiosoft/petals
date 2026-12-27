import type { MessageKey } from "@petals/i18n";
import type { IconName } from "./components/Icon";
import type { StringKey } from "./strings";

/** Admin side navigation. `badge` = a count shown next to the item. */
export interface NavItem {
  path: string;
  label: MessageKey;
  icon: IconName;
  badge?: "applications" | "support";
}

export interface NavGroup {
  /** Small uppercase heading above the group (admin string key). */
  label: StringKey;
  items: NavItem[];
}

export const NAV_GROUPS: NavGroup[] = [
  {
    label: "ui.group.operations",
    items: [
      { path: "/", label: "admin.nav.overview", icon: "dashboard" },
      { path: "/live", label: "admin.nav.liveOps", icon: "map" },
      { path: "/bookings", label: "admin.nav.bookings", icon: "calendar" },
      { path: "/dispatch", label: "admin.nav.dispatch", icon: "send" },
      { path: "/consultations", label: "admin.nav.consultations", icon: "message" },
    ],
  },
  {
    label: "ui.group.people",
    items: [
      { path: "/partners", label: "admin.nav.partners", icon: "users", badge: "applications" },
      { path: "/customers", label: "admin.nav.customers", icon: "user" },
    ],
  },
  {
    label: "ui.group.business",
    items: [
      { path: "/pricing", label: "admin.nav.pricing", icon: "tag" },
      { path: "/promotions", label: "admin.nav.promotions", icon: "megaphone" },
      { path: "/affiliates", label: "admin.nav.affiliates", icon: "link" },
      { path: "/finance", label: "admin.nav.finance", icon: "wallet" },
      { path: "/support", label: "admin.nav.support", icon: "life-buoy", badge: "support" },
      { path: "/reports", label: "admin.nav.reports", icon: "bar-chart" },
    ],
  },
];

/** Pinned to the bottom of the sidebar. */
export const NAV_FOOTER: NavItem[] = [{ path: "/settings", label: "admin.nav.settings", icon: "settings" }];

export const NAV: NavItem[] = [...NAV_GROUPS.flatMap((g) => g.items), ...NAV_FOOTER];
