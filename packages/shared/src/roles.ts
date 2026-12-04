export const USER_ROLES = ["customer", "partner", "admin"] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const ADMIN_ROLES = ["ops", "support", "finance", "super_admin"] as const;
export type AdminRole = (typeof ADMIN_ROLES)[number];

/**
 * What each admin role may do. Refund limits come from handoff §6.
 * Who may "Mark as paid" is still an open question (ARCHITECTURE.md §13):
 * defaulting to Finance + Super admin.
 */
export const ADMIN_PERMISSIONS = {
  "bookings.view": ["ops", "support", "finance", "super_admin"],
  "bookings.edit": ["ops", "support", "super_admin"],
  "dispatch.assign": ["ops", "super_admin"],
  "payments.mark_paid": ["finance", "super_admin"],
  "payments.refund": ["ops", "support", "finance", "super_admin"],
  "payouts.record": ["finance", "super_admin"],
  "partners.approve": ["ops", "super_admin"],
  "pricing.edit": ["super_admin"],
  "admins.manage": ["super_admin"],
} as const satisfies Record<string, readonly AdminRole[]>;

export type AdminPermission = keyof typeof ADMIN_PERMISSIONS;

export function adminCan(role: AdminRole, permission: AdminPermission): boolean {
  return (ADMIN_PERMISSIONS[permission] as readonly AdminRole[]).includes(role);
}

/** Largest refund each role may issue, in fils. null = no limit. */
export const REFUND_LIMIT_FILS: Record<AdminRole, number | null> = {
  ops: 100_00,
  support: 250_00,
  finance: null,
  super_admin: null,
};
