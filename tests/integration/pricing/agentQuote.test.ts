import postgres from 'postgres'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { makeAgentQuote, makeFallbackTenant } from '../../../layers/modules/agent/server/infrastructure/agentQuote'

// F4-T9: the agent's official price comes from pricing.resolvePrices in the fallback business (seed: business A).
const A = '00000000-0000-0000-0000-000000000001'
const CASHIER_A = '00000003-0000-4000-8000-000000000003'
const MAYORISTA = 'c0000002-0000-4000-8000-000000000002'

describe.skipIf(!process.env.DATABASE_URL)('agent quote', () => {
  const admin = postgres(process.env.DATABASE_ADMIN_URL ?? 'postgresql://postgres:postgres@127.0.0.1:54322/postgres', { max: 1 })
  const product = { id: '', name: 'SEED-001', sku: 'SEED-001', brand: null, unit: 'unidad', stock: 0, avg_cost: null }
  // Only platform_config is read through the service client: a stub answers it.
  const db = { from: () => ({ select: () => ({ limit: () => ({ maybeSingle: async () => ({ data: { fallback_tenant_id: A }, error: null }) }) }) }) }
  beforeAll(async () => {
    product.id = (await admin`select id from public.products where tenant_id = ${A} and sku = 'SEED-001'`)[0]!.id
  })
  afterAll(() => admin.end({ timeout: 5 }))

  it('quotes with the domain as the seller, in the fallback business', async () => {
    const quote = makeAgentQuote(CASHIER_A, makeFallbackTenant(db as never))
    const [{ r }] = await admin`select public.resolve_sale_item_pricing(${product.id}, 'caja', 2, ${MAYORISTA}) as r`
    expect(await quote(product, 2, 'caja', MAYORISTA))
      .toEqual({ unit_name: 'caja', price: Number(r.price_uom), factor: 20, currency: 'PEN' })
    await expect(quote(product, 1, 'docena', null)).rejects.toThrow('Unidad "docena" no configurada para este producto')
  })
})
