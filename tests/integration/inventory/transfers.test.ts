import postgres from 'postgres'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { makeTransferPorts, receive, transferStock } from '../../../layers/core/server/contexts/inventory'
import type { TransferPorts } from '../../../layers/core/server/contexts/inventory'
import { Quantity } from '../../../layers/core/server/shared/domain/quantity'
import { createDb } from '../../../layers/core/server/shared/infrastructure/db/client'
import { createUnitOfWork } from '../../../layers/core/server/shared/infrastructure/unitOfWork'

// F5-T11: transfers between two locations. These tests commit; the product and the second location are removed after.
const url = process.env.DATABASE_URL
const A = '00000000-0000-0000-0000-000000000001'
const OWNER = '00000001-0000-4000-8000-000000000001'

describe.skipIf(!url)('stock transfers', () => {
  const { db, close } = createDb(url ?? 'postgresql://unused@127.0.0.1:1/x', { max: 10 })
  const uow = createUnitOfWork(() => db)
  const admin = postgres(process.env.DATABASE_ADMIN_URL ?? 'postgresql://postgres:postgres@127.0.0.1:54322/postgres', { max: 1 })
  let [store, warehouse, product] = ['', '', '']

  const run = <T>(fn: (ports: TransferPorts) => Promise<T>) =>
    uow.run({ tenantId: A, userId: OWNER }, (tx) => fn(makeTransferPorts(tx)))
  const transfer = (from: string, to: string, qty: string) => run((p) => transferStock(p, { productId: product, from, to, qty: Quantity.of(qty) }))
  /** INV1 and INV2 in one location, plus the value of its layers. */
  const at = async (location: string) => {
    const [s] = await admin`select b.stock_on_hand::text as balance, b.avg_cost::text as avg,
        (select sum(qty)::text from public.stock_movements where product_id = ${product} and location_id = ${location}) as movements,
        (select sum(qty_remaining)::text from public.stock_cost_layers where product_id = ${product} and location_id = ${location}) as layers,
        (select sum(qty_remaining * cost_unit)::numeric(12,4)::text from public.stock_cost_layers where product_id = ${product} and location_id = ${location}) as value
      from public.inventory_balances b where b.product_id = ${product} and b.location_id = ${location}`
    return { ...s }
  }

  beforeAll(async () => {
    store = String((await admin`select public.default_location_id(${A}) as id`)[0]!.id)
    warehouse = String((await admin`insert into public.locations (tenant_id, name, kind) values (${A}, 'Almacén de prueba', 'warehouse') returning id`)[0]!.id)
    product = String((await admin`insert into public.products (tenant_id, sku, name, unit)
      values (${A}, ${'CHAR-TR-' + crypto.randomUUID().slice(0, 8)}, 'Transferencias', 'unidad') returning id`)[0]!.id)
    await run(async (ports) => {
      const balance = (await ports.repo.lockBalances([product], store)).get(product)!
      const ref = { type: 'adjustment_in' as const, refTable: 'test', refId: null }
      await receive(ports, balance, store, Quantity.of('10'), '2', ref, { source: 'adjustment' })
      await receive(ports, balance, store, Quantity.of('5'), '3', ref, { source: 'adjustment' })
    })
  })

  afterAll(async () => {
    await admin`delete from public.outbox_events where type = 'StockTransferred' and payload->>'productId' = ${product}`
    for (const t of ['stock_movements', 'stock_cost_layers', 'inventory_balances']) {
      await admin.unsafe(`delete from public.${t} where product_id = $1`, [product])
    }
    await admin`delete from public.products where id = ${product}`
    await admin`delete from public.locations where id = ${warehouse}`
    await Promise.all([close(), admin.end({ timeout: 5 })])
  })

  it('moves the FIFO layers at their exact cost: INV1 and INV2 hold in both locations and the total value does not change', async () => {
    await transfer(store, warehouse, '12')
    expect(await at(store)).toEqual({ balance: '3.000', avg: '2.3333', movements: '3.000', layers: '3.000', value: '9.0000' })
    // 10 at 2 and 2 at 3: (20 + 6) / 12.
    expect(await at(warehouse)).toEqual({ balance: '12.000', avg: '2.1667', movements: '12.000', layers: '12.000', value: '26.0000' })
    const [e] = await admin`select count(*)::int as n from public.outbox_events where type = 'StockTransferred' and payload->>'productId' = ${product}`
    expect(e!.n).toBe(1)
    // product_catalog keeps one row per product, with the stock of the main location.
    expect((await admin`select stock_on_hand::text from public.product_catalog where id = ${product}`).map((r) => r.stock_on_hand)).toEqual(['3.000'])
  })

  it('opposite transfers at once do not deadlock; more than the origin holds is rejected', async () => {
    await Promise.all(Array.from({ length: 3 }, () => [transfer(store, warehouse, '1'), transfer(warehouse, store, '1')]).flat())
    const [s, w] = [await at(store), await at(warehouse)]
    expect([s.balance, w.balance]).toEqual(['3.000', '12.000'])
    expect(Number(s.value) + Number(w.value)).toBe(35)
    await expect(transfer(store, warehouse, '4')).rejects.toThrow('Stock insuficiente para Transferencias')
  })

  it('the same location or one of another business is rejected', async () => {
    await expect(transfer(store, store, '1')).rejects.toThrow('Elige dos ubicaciones activas y distintas')
    await expect(transfer(store, crypto.randomUUID(), '1')).rejects.toThrow('Elige dos ubicaciones activas y distintas')
  })
})
