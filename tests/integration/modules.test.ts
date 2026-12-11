import postgres from 'postgres'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'

import { createDb } from '../../layers/core/server/shared/infrastructure/db/client'
import { createEventPublisher, createSubscriberRegistry } from '../../layers/core/server/shared/infrastructure/outbox'
import { activeModuleIds, setModuleEnabled } from '../../layers/core/server/shared/infrastructure/tenantModules'
import { createUnitOfWork } from '../../layers/core/server/shared/infrastructure/unitOfWork'
import { defineModule } from '../../layers/core/server/shared/modules/defineModule'
import { createModuleRegistry } from '../../layers/core/server/shared/modules/registry'

// F8-T1: a module is on or off per business; its routes and its event subscriptions follow that state.
const url = process.env.DATABASE_URL
const adminUrl = process.env.DATABASE_ADMIN_URL ?? 'postgresql://postgres:postgres@127.0.0.1:54322/postgres'
const A = { tenantId: '00000000-0000-0000-0000-000000000001', userId: '00000001-0000-4000-8000-000000000001' }
const B = { tenantId: '00000000-0000-0000-0000-0000000000a1', userId: '000000a0-0000-4000-8000-0000000000a0' }
const TYPE = 'zz.modules.happened'

describe.skipIf(!url)('modules per business', () => {
  const admin = postgres(adminUrl, { max: 1, prepare: false })
  const client = createDb(url ?? 'postgresql://unused@127.0.0.1:1/x', { max: 1 })
  const uow = createUnitOfWork(() => client.db)
  const subscribers = createSubscriberRegistry()
  const registry = createModuleRegistry(subscribers)
  registry.register(defineModule({
    id: 'zz-base', name: 'Base', kind: 'module', routes: { api: ['/api/zz-base'] },
    subscribes: [{ type: TYPE, id: 'count', handler: async () => {} }]
  }))
  registry.register(defineModule({ id: 'zz-child', name: 'Hijo', kind: 'module', dependsOn: ['zz-base'] }))
  const publisher = createEventPublisher(subscribers)

  const cleanup = () => admin.unsafe(`delete from public.tenant_modules where module_id like 'zz-%'`)
  beforeEach(cleanup)
  afterAll(async () => {
    await cleanup()
    await admin.unsafe(`delete from public.outbox_events where type = '${TYPE}'`)
    await admin.end({ timeout: 5 })
    await client.close()
  })

  const active = (ctx: typeof A) => uow.run(ctx, tx => activeModuleIds(tx, registry))
  const set = (ctx: typeof A, id: string, enabled: boolean) => uow.run(ctx, tx => setModuleEnabled(tx, registry, id, enabled))
  const deliveries = async (ctx: typeof A) => {
    const id = await uow.run(ctx, tx => publisher.publish(tx, { tenantId: ctx.tenantId, type: TYPE }))
    return (await admin.unsafe(`select count(*)::int as n from public.outbox_deliveries where event_id = '${id}'`))[0]!.n
  }

  it('respects dependencies in both directions and only affects the session business', async () => {
    await expect(set(A, 'zz-child', true)).rejects.toThrow('Primero activa: zz-base')
    await set(A, 'zz-base', true)
    await set(A, 'zz-child', true)
    await expect(set(A, 'zz-base', false)).rejects.toThrow('Primero desactiva: zz-child')
    expect([...(await active(A))].filter(m => m.startsWith('zz-')).sort()).toEqual(['zz-base', 'zz-child'])
    expect([...(await active(B))].filter(m => m.startsWith('zz-'))).toEqual([])
    expect(registry.forApiPath('/api/zz-base/items')?.id).toBe('zz-base')
  })

  it('delivers module events only to businesses that have the module on', async () => {
    expect(await deliveries(A)).toBe(0)
    await set(A, 'zz-base', true)
    expect(await deliveries(A)).toBe(1)
    expect(await deliveries(B)).toBe(0)
    await set(A, 'zz-base', false)
    expect(await deliveries(A)).toBe(0)
  })
})
