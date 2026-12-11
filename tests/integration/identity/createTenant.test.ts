import postgres from 'postgres'
import { afterAll, describe, expect, it } from 'vitest'

import { createTenant, makeDrizzleTenantRepository } from '../../../layers/core/server/contexts/identity'
import { createDb } from '../../../layers/core/server/shared/infrastructure/db/client'
import { createUnitOfWork } from '../../../layers/core/server/shared/infrastructure/unitOfWork'

// F8-T12: a new business is ready for its business type, and only its owner belongs to it.
const url = process.env.DATABASE_URL
const adminUrl = process.env.DATABASE_ADMIN_URL ?? 'postgresql://postgres:postgres@127.0.0.1:54322/postgres'
const OWNER = '00000001-0000-4000-8000-000000000001'
const A = '00000000-0000-0000-0000-000000000001'

describe.skipIf(!url)('createTenant', () => {
  const admin = postgres(adminUrl, { max: 1, prepare: false })
  const client = createDb(url ?? 'postgresql://unused@127.0.0.1:1/x', { max: 1 })
  const uow = createUnitOfWork(() => client.db)
  afterAll(async () => {
    await admin.end({ timeout: 5 })
    await client.close()
  })

  // Rolled back at the end: the test leaves no business behind.
  const created = (businessType: string) => uow.run({ tenantId: A, userId: OWNER }, async (tx) => {
    const id = await createTenant(makeDrizzleTenantRepository(tx), { slug: `zz-${businessType}`, name: 'Prueba', businessType, ownerId: OWNER })
    const [state] = await tx.execute<Record<string, unknown>>(`select
      (select array_agg(module_id order by module_id) from tenant_modules where tenant_id = '${id}' and enabled) as modules,
      (select array_agg(code order by code) from uom_catalog where tenant_id = '${id}') as units,
      (select count(*)::int from product_categories where tenant_id = '${id}') as categories,
      (select array_agg(user_id::text || ':' || role) from memberships where tenant_id = '${id}') as members,
      (select count(*)::int from document_series where tenant_id = '${id}') as series,
      (select count(*)::int from locations where tenant_id = '${id}' and is_default) as locations` as never) as unknown as Array<Record<string, unknown>>
    throw Object.assign(new Error('rollback'), { state })
  }).catch((e: { state?: Record<string, unknown> }) => {
    if (!e.state) throw e
    return e.state
  })

  it('generic: only the core, basic units, no categories; the creator is the only owner', async () => {
    expect(await created('generic')).toEqual({
      modules: null, units: ['caja', 'docena', 'paquete', 'unidad'], categories: 0, members: [`${OWNER}:owner`], series: 3, locations: 1
    })
  })

  it('papeleria: papeleria and kits on, the store categories', async () => {
    const state = await created('papeleria')
    expect(state.modules).toEqual(['kits', 'papeleria'])
    expect(state.categories).toBe(7)
  })

  it('an unknown business type creates nothing', async () => {
    await expect(created('taller')).rejects.toThrow('Giro desconocido')
  })
})
