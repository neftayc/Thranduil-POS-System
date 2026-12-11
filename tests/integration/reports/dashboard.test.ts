import postgres from 'postgres'
import { afterAll, describe, expect, it } from 'vitest'

import { makeReservationPorts, receive } from '../../../layers/core/server/contexts/inventory'
import { cashSessionReport, dashboard, financialSummary, salesSummary } from '../../../layers/core/server/contexts/reports'
import { makeCashPorts, makeSalesPorts, openCashSession, closeCashSession, registerSale, voidSale } from '../../../layers/core/server/contexts/sales'
import { Money } from '../../../layers/core/server/shared/domain/money'
import { Quantity } from '../../../layers/core/server/shared/domain/quantity'
import { createDb } from '../../../layers/core/server/shared/infrastructure/db/client'
import { createUnitOfWork } from '../../../layers/core/server/shared/infrastructure/unitOfWork'

const url = process.env.DATABASE_URL
const A = '00000000-0000-0000-0000-000000000001'
const OWNER = '00000001-0000-4000-8000-000000000001'

describe.skipIf(!url)('R1 dashboard, R8 POS summary and R2 financial summary (F7-T4 to F7-T6)', () => {
  const { db, close } = createDb(url ?? 'postgresql://unused@127.0.0.1:1/x', { max: 4 })
  const uow = createUnitOfWork(() => db)
  const admin = postgres(process.env.DATABASE_ADMIN_URL ?? 'postgresql://postgres:postgres@127.0.0.1:54322/postgres', { max: 1 })
  const run = <T>(fn: Parameters<typeof uow.run<T>>[1]) => uow.run({ tenantId: A, userId: OWNER }, fn)
  let productId = ''
  let session = ''

  afterAll(async () => {
    const sales = (await admin`select sale_id from public.sale_items where product_id = ${productId}`).map((r) => r.sale_id)
    await admin`delete from public.outbox_events where payload->>'saleId' = any(${sales}::text[]) or payload->>'sessionId' = ${session}`
    await admin`delete from public.cash_movements where session_id = ${session}`
    for (const t of ['sale_cost_allocations', 'sale_payments', 'sale_items']) await admin.unsafe(`delete from public.${t} where sale_id = any($1::uuid[])`, [sales])
    await admin`delete from public.sales where id = any(${sales}::uuid[])`
    await admin`delete from public.cash_sessions where id = ${session}`
    for (const t of ['stock_movements', 'stock_cost_layers', 'inventory_balances', 'product_prices']) await admin.unsafe(`delete from public.${t} where product_id = $1`, [productId])
    await admin`delete from public.products where id = ${productId}`
    await admin.end()
    await close()
  })

  it('a cash sale adds its total and FIFO cost; voiding it the same day leaves the totals as they were', async () => {
    const [p] = await admin`insert into public.products (tenant_id, sku, name, unit) values (${A}, ${'T-DASH-' + crypto.randomUUID().slice(0, 8)}, 'Dash', 'unidad') returning id`
    productId = String(p!.id)
    await admin`insert into public.product_prices (tenant_id, product_id, regular_price, sale_price) values (${A}, ${productId}, 5, 5)`
    await run(async (tx) => {
      const ports = makeReservationPorts(tx)
      const loc = await ports.repo.defaultLocation()
      const balance = (await ports.repo.lockBalances([productId], loc)).get(productId)!
      await receive(ports, balance, loc, Quantity.of('10'), '2', { type: 'adjustment_in', refTable: 'test', refId: null }, { source: 'adjustment' })
    })
    session = (await run((tx) => openCashSession(makeCashPorts(tx, A), { openingAmount: Money.of('0') }))).id
    const totals = async () => {
      const d = await run((tx) => dashboard(tx, {}, true))
      const today = (await run((tx) => salesSummary(tx, {}))) as { salesCount: number; revenue: string }
      const f = await run((tx) => financialSummary(tx, { code: null, from: '2000-01-01', to: '2999-12-31', adjustmentsAsSales: false }))
      return { count: d.salesCount, net: d.salesNet, cost: d.costOfSales, todayCount: today.salesCount, todayNet: String(today.revenue),
        fSales: f.sales_total!, fCogs: f.sales_cogs_total! }
    }
    const before = await totals()
    const sale = await run((tx) => registerSale(makeSalesPorts(tx, A), {
      userId: OWNER, can: { adjust: true, onBehalf: true, approve: true }, paymentMethod: 'efectivo',
      lines: [{ productId, unitName: 'unidad', qty: Quantity.of('2') }]
    }))
    const sold = await totals()
    expect([sold.count - before.count, Money.of(sold.net).minus(Money.of(before.net)).toString(),
      Money.of(sold.cost!).minus(Money.of(before.cost!)).toString(), sold.todayCount - before.todayCount,
      Money.of(sold.todayNet).minus(Money.of(before.todayNet)).toString(), Money.of(sold.fSales).minus(Money.of(before.fSales)).toString(),
      Money.of(sold.fCogs).minus(Money.of(before.fCogs)).toString()]).toEqual([1, '10.00', '4.00', 1, '10.00', '10.00', '4.00'])
    await run((tx) => voidSale(makeSalesPorts(tx, A), { saleId: sale.id, reason: 'Prueba' }))
    expect(await totals()).toEqual(before)
    const closed = await run((tx) => closeCashSession(makeCashPorts(tx, A), { countedAmount: Money.of('0') }))
    // R10 (F7-T11): the Z report agrees with the close and lists the voided sale apart.
    const z = (await run((tx) => cashSessionReport(tx, session, { userId: OWNER, canViewAll: false }))) as Record<string, unknown>
    expect([z.cash_sales, z.cash_refunds, z.expected_amount, z.difference, z.sales_by_method])
      .toEqual([10, 10, Number(closed.expected.toNumericString()), 0, []])
    expect(z.voided_by_method).toEqual([{ method: 'efectivo', count: 1, total: 10 }])
    // Someone else's session without cash.view_all is not found.
    await expect(run((tx) => cashSessionReport(tx, session, { userId: crypto.randomUUID(), canViewAll: false }))).rejects.toThrow('no encontrada')
    // Without reports.costs the cost fields are hidden.
    expect((await run((tx) => dashboard(tx, {}, false))).costOfSales).toBeNull()
  })
})
