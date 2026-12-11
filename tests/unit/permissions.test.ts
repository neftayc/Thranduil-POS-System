import { describe, expect, it } from 'vitest'

import {
  can,
  effectivePermissions,
  PERMISSIONS,
  ROLE_PERMISSIONS,
  ROLES,
  type Permission,
  type Role
} from '../../layers/core/server/shared/domain/permissions'

// Architecture §10.1 transcribed cell by cell: [owner, manager, cashier].
const MATRIX: Record<Permission, [boolean, boolean, boolean]> = {
  'sales.register': [true, true, true],
  'sales.manual_discount': [true, true, false],
  'sales.on_behalf': [true, true, false],
  'sales.approve': [true, true, false],
  'sales.void': [true, true, false],
  'returns.register': [true, true, false],
  'cash.operate': [true, true, true],
  'cash.view_all': [true, true, false],
  'products.view': [true, true, true],
  'products.edit': [true, true, false],
  'kits.plan': [true, true, false],
  'pricing.edit': [true, false, false],
  'purchases.register': [true, true, false],
  'inventory.count': [true, true, true],
  'inventory.apply': [true, true, false],
  'customers.edit': [true, true, true],
  'suppliers.edit': [true, true, false],
  'reports.sales': [true, true, false],
  'reports.costs': [true, false, false],
  'users.manage': [true, false, false],
  'settings.manage': [true, false, false],
  'school_lists.view': [true, true, true],
  'school_lists.edit': [true, true, false],
  'school_stock.view': [true, true, true]
}
const ORDER: Role[] = ['owner', 'manager', 'cashier']

describe('permission matrix (§10.1)', () => {
  it('lists exactly the 24 permissions of the matrix', () => {
    expect([...PERMISSIONS].sort()).toEqual(Object.keys(MATRIX).sort())
    expect(PERMISSIONS).toHaveLength(24)
    expect([...ROLES]).toEqual(ORDER)
  })

  for (const permission of Object.keys(MATRIX) as Permission[]) {
    for (const [index, role] of ORDER.entries()) {
      const expected = MATRIX[permission][index]
      it(`${role} ${expected ? 'has' : 'lacks'} ${permission}`, () => {
        expect(can(role, permission)).toBe(expected)
        expect(ROLE_PERMISSIONS[role].includes(permission)).toBe(expected)
      })
    }
  }

  it('has no duplicate permissions per role', () => {
    for (const role of ROLES) expect(new Set(ROLE_PERMISSIONS[role]).size).toBe(ROLE_PERMISSIONS[role].length)
  })
})

describe('can() with grants (D57)', () => {
  it('a grant adds a permission the role lacks', () => {
    expect(can('cashier', 'sales.manual_discount')).toBe(false)
    expect(can('cashier', 'sales.manual_discount', ['sales.manual_discount'])).toBe(true)
  })

  it('a grant does not widen anything else', () => {
    expect(can('cashier', 'pricing.edit', ['sales.manual_discount'])).toBe(false)
    expect(can('cashier', 'sales.void', ['sales.manual_discount'])).toBe(false)
  })

  it('effective permissions are the union of role and grants', () => {
    const effective = effectivePermissions('cashier', ['sales.manual_discount'])
    expect(effective).toEqual(new Set([...ROLE_PERMISSIONS.cashier, 'sales.manual_discount']))
  })

  it('a grant never removes a role permission and accepts any iterable', () => {
    expect(can('manager', 'sales.void', new Set<Permission>())).toBe(true)
    expect(can('manager', 'sales.void', [])).toBe(true)
  })

  it('an unknown or missing role gets nothing, even with grants', () => {
    expect(can('seller', 'sales.register')).toBe(false)
    expect(can(undefined, 'sales.register', ['sales.register'])).toBe(false)
    expect(can(null, 'products.view')).toBe(false)
    expect(effectivePermissions('', ['sales.register']).size).toBe(0)
  })
})
