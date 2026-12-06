import postgres from 'postgres'
import { afterAll, describe, expect, it } from 'vitest'

import { issue, makeInventoryPorts, receive } from '../../../layers/core/server/contexts/inventory'
import { Quantity } from '../../../layers/core/server/shared/domain/quantity'
import { createDb } from '../../../layers/core/server/shared/infrastructure/db/client'
import { createUnitOfWork } from '../../../layers/core/server/shared/infrastructure/unitOfWork'

// F5-T6: the inventory adapter under real parallel connections (fase-5 §4). These tests commit, so their products are
// removed afterwards. The reservation race is in F5-T10 and the open-count race in F5-T9.
const url = process.env.DATABASE_URL
const A = '00000000-0000-0000-0000-000000000001'
const OWNER = '00000001-0000-4000-8000-000000000001'

describe.skipIf(!url)('inventory concurrency', () => {
  const { db, close } = createDb(url ?? 'postgresql://unused@127.0.0.1:1/x', { max: 20 })
  const uow = createUnitOfWork(() => db)
  const admin = postgres(process.env.DATABASE_ADMIN_URL ?? 'postgresql://postgres:postgres@127.0.0.1:54322/postgres', { max: 1 })
  const created: string[] = []

  const run = <T>(fn: (ports: ReturnType<typeof makeInventoryPorts>, location: string) => Promise<T>) =>
    uow.run({ tenantId: A, userId: OWNER }, async (tx) => {
      const ports = makeInventoryPorts(tx)
      return fn(ports, await ports.repo.defaultLocation())
    })
  const stockIn = (id: string, qty: string, cost: string) => run(async (ports, loc) => {
    const balance = (await ports.repo.lockBalances([id], loc)).get(id)!
    await receive(ports, balance, loc, Quantity.of(qty), cost, { type: 'adjustment_in', refTable: 'test', refId: null }, { source: 'adjustment' })
  })
  const stockOut = (ids: string[], qty: string) => run(async (ports, loc) => {
    const balances = await ports.repo.lockBalances(ids, loc)
    for (const id of ids) await issue(ports, balances.get(id)!, loc, Quantity.of(qty), { type: 'adjustment_out', refTable: 'test', refId: null })
  })
  const product = async () => {
    const [p] = await admin`insert into public.products (tenant_id, sku, name, unit)
                            values (${A}, ${'CHAR-CC-' + crypto.randomUUID().slice(0, 8)}, 'Concurrencia', 'unidad') returning id`
    created.push(p!.id)
    return String(p!.id)
  }
  /** INV1 and INV2: balance = movements = layers. */
  const state = async (id: string) => {
    const [s] = await admin`select b.stock_on_hand::text as balance, b.avg_cost::text as avg,
                                   (select sum(qty)::text from public.stock_movements where product_id = ${id}) as movements,
                                   (select sum(qty_remaining)::text from public.stock_cost_layers where product_id = ${id}) as layers
                            from public.inventory_balances b where b.product_id = ${id}`
    return { ...s }
  }

  afterAll(async () => {
    await admin`delete from public.outbox_events where type = 'StockLow' and payload->>'productId' = any(${created})`
    await admin`delete from public.stock_reconciliation_log where product_id = any(${created}::uuid[])`
    for (const t of ['stock_movements', 'stock_cost_layers', 'inventory_balances']) {
      await admin.unsafe(`delete from public.${t} where product_id = any($1::uuid[])`, [created])
    }
    await admin`delete from public.products where id = any(${created}::uuid[])`
    await Promise.all([close(), admin.end({ timeout: 5 })])
  })

  it('20 simultaneous outbounds of 1 over a stock of 10: exactly 10 succeed and the stock ends at 0', async () => {
    const id = await product()
    await stockIn(id, '6', '2')
    await stockIn(id, '4', '3')
    const results = await Promise.allSettled(Array.from({ length: 20 }, () => stockOut([id], '1')))
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(10)
    const reasons = results.flatMap((r) => (r.status === 'rejected' ? [(r.reason as Error).message] : []))
    expect(reasons).toEqual(Array(10).fill('Stock insuficiente para Concurrencia'))
    expect(await state(id)).toEqual({ balance: '0.000', avg: '2.4000', movements: '0.000', layers: '0.000' })
  })

  it('an inbound and an outbound at once end as one of the two serial orders', async () => {
    const id = await product()
    await stockIn(id, '10', '2')
    await Promise.all([stockIn(id, '5', '3'), stockOut([id], '4')])
    const s = await state(id)
    expect(s).toMatchObject({ balance: '11.000', movements: '11.000', layers: '11.000' })
    // In first: (10 × 2 + 5 × 3) / 15 = 2.3333; out first: (6 × 2 + 5 × 3) / 11 = 2.4545.
    expect(['2.3333', '2.4545']).toContain(s.avg)
  })

  it('transactions over A and B in opposite order do not deadlock', async () => {
    const [a, b] = [await product(), await product()]
    await stockIn(a, '10', '1')
    await stockIn(b, '10', '1')
    await Promise.all(Array.from({ length: 5 }, () => [stockOut([a, b], '1'), stockOut([b, a], '1')]).flat())
    expect(await state(a)).toMatchObject({ balance: '0.000', movements: '0.000', layers: '0.000' })
    expect(await state(b)).toMatchObject({ balance: '0.000', movements: '0.000', layers: '0.000' })
  })

  it('deployment order: issue rejects when the layers do not cover the balance, and works after reconcile_stock()', async () => {
    const id = await product()
    await stockIn(id, '10', '2')
    // A legacy write raised the balance without a layer (I4): 15 on hand, 10 in layers.
    await admin`update public.inventory_balances set stock_on_hand = 15 where product_id = ${id}`
    await expect(stockOut([id], '12')).rejects.toThrow('Stock insuficiente para Concurrencia')
    await admin`select public.reconcile_stock()`
    await stockOut([id], '12')
    expect(await state(id)).toMatchObject({ balance: '3.000', movements: '3.000', layers: '3.000' })
  })

  it('F5-T12: an outbound that crosses minStock leaves exactly one StockLow; later outbounds below it do not repeat it', async () => {
    const id = await product()
    await stockIn(id, '10', '1')
    await admin`update public.inventory_balances set min_stock = 5 where product_id = ${id}`
    const events = async () => (await admin`select count(*)::int as n from public.outbox_events
                                             where type = 'StockLow' and payload->>'productId' = ${id}`)[0]!.n
    await stockOut([id], '4')
    expect(await events()).toBe(0)
    await stockOut([id], '2')
    await stockOut([id], '1')
    expect(await events()).toBe(1)
  })
})
