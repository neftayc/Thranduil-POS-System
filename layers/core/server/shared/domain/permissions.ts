// Permission matrix (architecture §10.1, D45) as data. Permissions are enforced in the domain and in
// defineApiHandler; the frontend only uses them to show or hide things.
// Module and vertical permissions (kits.plan, school_*) are listed here too, so the matrix stays in one place.

export const ROLES = ['owner', 'manager', 'cashier'] as const
export type Role = (typeof ROLES)[number]

export const PERMISSIONS = [
  'sales.register',
  'sales.manual_discount',
  'sales.on_behalf',
  'sales.approve',
  'sales.void',
  'returns.register',
  'cash.operate',
  'cash.view_all',
  'products.view',
  'products.edit',
  'kits.plan',
  'pricing.edit',
  'purchases.register',
  'inventory.count',
  'inventory.apply',
  'customers.edit',
  'suppliers.edit',
  'reports.sales',
  'reports.costs',
  'users.manage',
  'settings.manage',
  // Papelería vertical (F8-T10): enforced only on its routes; inert for a business without the vertical.
  'school_lists.view',
  'school_lists.edit',
  'school_stock.view'
] as const
export type Permission = (typeof PERMISSIONS)[number]

const CASHIER: readonly Permission[] = [
  'sales.register',
  'cash.operate',
  'products.view',
  'inventory.count',
  'customers.edit',
  'school_lists.view',
  'school_stock.view'
]

const MANAGER: readonly Permission[] = [
  ...CASHIER,
  'sales.manual_discount',
  'sales.on_behalf',
  'sales.approve',
  'sales.void',
  'returns.register',
  'cash.view_all',
  'products.edit',
  'kits.plan',
  'purchases.register',
  'inventory.apply',
  'suppliers.edit',
  'reports.sales',
  'school_lists.edit'
]

// The owner has everything the manager has plus the owner-only permissions.
const OWNER: readonly Permission[] = [...MANAGER, 'pricing.edit', 'reports.costs', 'users.manage', 'settings.manage']

export const ROLE_PERMISSIONS: Readonly<Record<Role, readonly Permission[]>> = Object.freeze({
  owner: OWNER,
  manager: MANAGER,
  cashier: CASHIER
})

export const isRole = (value: unknown): value is Role =>
  typeof value === 'string' && (ROLES as readonly string[]).includes(value)

export const isPermission = (value: unknown): value is Permission =>
  typeof value === 'string' && (PERMISSIONS as readonly string[]).includes(value)

// Effective permissions = role permissions ∪ per-user grants (D57, table membership_permissions; given by the owner). An unknown role gets nothing, even with grants: the role is the base of every user.
export const effectivePermissions = (
  role: string | null | undefined,
  granted: Iterable<Permission> = []
): ReadonlySet<Permission> => {
  if (!isRole(role)) return new Set()
  return new Set<Permission>([...ROLE_PERMISSIONS[role], ...granted])
}

export const can = (
  role: string | null | undefined,
  permission: Permission,
  granted: Iterable<Permission> = []
): boolean => effectivePermissions(role, granted).has(permission)
