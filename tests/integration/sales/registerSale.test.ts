import postgres from 'postgres'
import { afterAll, describe, expect, it } from 'vitest'

import { makeReservationPorts, receive, reserveStock } from '../../../layers/core/server/contexts/inventory'
import {
  closeCashSession, makeCashPorts, makeSalesPorts, openCashSession, recordCashMovement, registerSale, type RegisterSaleInput
} from '../../../layers/core/server/contexts/sales'
import { Money } from '../../../layers/core/server/shared/domain/money'
import { Quantity } from '../../../layers/core/server/shared/domain/quantity'
import { createDb } from '../../../layers/core/server/shared/infrastructure/db/client'
import { createUnitOfWork } from '../../../layers/core/server/shared/infrastructure/unitOfWork'

// F6-T5: registerSale against the local database, with real parallel connections. Rows are removed after.
const url = process.env.DATABASE_URL
const A = '00000000-0000-0000-0000-000000000001'
const OWNER = '00000001-0000-4000-8000-000000000001'
const MANAGER = '00000002-0000-4000-8000-000000000002'
const CASHIER = '00000003-0000-4000-8000-000000000003'
const owner = { adjust: true, onBehalf: true, approve: true }

describe.skipIf(!url)('registerSale', () => {
  const { db, close } = createDb(url ?? 'postgresql://unused@127.0.0.1:1/x', { max: 10 })
  const uow = createUnitOfWork(() => db)
  const admin = postgres(process.env.DATABASE_ADMIN_URL ?? 'postgresql://postgres:postgres@127.0.0.1:54322/postgres', { max: 1 })
  const created: string[] = []
  const sessions: string[] = []

  const sell = (input: Partial<RegisterSaleInput> & Pick<RegisterSaleInput, 'lines'>, userId = OWNER) =>
    uow.run({ tenantId: A, userId }, (tx) => registerSale(makeSalesPorts(tx, A), { userId, can: owner, ...input }))
  const line = (productId: string, qty: string, extra = {}) => ({ productId, unitName: 'unidad', qty: Quantity.of(qty), ...extra })

  /** Price 5.00 (IGV included) and two FIFO layers: 10 at 2.00 and 10 at 3.00. */
  const product = async () => {
    const [p] = await admin`insert into public.products (tenant_id, sku, name, unit)
                            values (${A}, ${'T-SALE-' + crypto.randomUUID().slice(0, 8)}, 'Venta', 'unidad') returning id`
    const id = String(p!.id)
    created.push(id)
    await admin`insert into public.product_prices (tenant_id, product_id, regular_price, sale_price) values (${A}, ${id}, 5, 5)`
    await uow.run({ tenantId: A, userId: OWNER }, async (tx) => {
      const ports = makeReservationPorts(tx)
      const loc = await ports.repo.defaultLocation()
      for (const cost of ['2', '3']) {
        const balance = (await ports.repo.lockBalances([id], loc)).get(id)!
        await receive(ports, balance, loc, Quantity.of('10'), cost, { type: 'adjustment_in', refTable: 'test', refId: null }, { source: 'adjustment' })
      }
    })
    return id
  }
  const saleOf = async (saleId: string) => {
    const [s] = await admin`select series, number::text, total::text, tax_total::text, subtotal::text,
      (select coalesce(sum(total), 0)::text from public.sale_items where sale_id = s.id) as lines,
      (select coalesce(sum(amount), 0)::text from public.sale_payments where sale_id = s.id) as paid,
      (select coalesce(sum(total_cost), 0)::text from public.sale_cost_allocations where sale_id = s.id) as cost,
      (select coalesce(sum(amount), 0)::text from public.cash_movements where sale_id = s.id) as cash
      from public.sales s where id = ${saleId}`
    return { ...s }
  }
  const onHand = async (id: string) =>
    String((await admin`select stock_on_hand::text as q from public.inventory_balances where product_id = ${id}`)[0]!.q)

  afterAll(async () => {
    const sales = await admin`select sale_id from public.sale_items where product_id = any(${created}::uuid[])`
    const ids = sales.map((s) => s.sale_id)
    await admin`delete from public.outbox_events where payload->>'saleId' = any(${ids}::text[])`
    await admin`delete from public.outbox_events where type = 'CashSessionClosed' and payload->>'sessionId' = any(${sessions}::text[])`
    await admin`delete from public.cash_movements where sale_id = any(${ids}::uuid[]) or session_id = any(${sessions}::uuid[])`
    await admin`delete from public.sale_cost_allocations where sale_id = any(${ids}::uuid[])`
    await admin`delete from public.sale_items where sale_id = any(${ids}::uuid[])`
    await admin`delete from public.sales where id = any(${ids}::uuid[])`
    await admin`delete from public.cash_sessions where id = any(${sessions}::uuid[])`
    for (const t of ['stock_reservations', 'stock_movements', 'stock_cost_layers', 'inventory_balances', 'product_prices']) {
      await admin.unsafe(`delete from public.${t} where product_id = any($1::uuid[])`, [created])
    }
    await admin`delete from public.products where id = any(${created}::uuid[])`
    await Promise.all([close(), admin.end({ timeout: 5 })])
  })

  it('a cash sale: FIFO cost, totals equal to the stored lines, IGV per line, payment, cash movement and number', async () => {
    const id = await product()
    const [cs] = await admin`insert into public.cash_sessions (tenant_id, location_id, user_id, opening_amount)
                             values (${A}, public.default_location_id(${A}), ${OWNER}, 123.45) returning id`
    sessions.push(String(cs!.id))
    const r = await sell({ lines: [line(id, '12'), line(id, '1', { priceUnit: '4.50', reason: 'Cliente frecuente' })] })
    // 12 × 5.00 + 1 × 4.50; IGV included per line: 9.15 + 0.69. Cost: 10 × 2 + 3 × 3.
    expect(await saleOf(r.id)).toEqual({
      series: 'T001', number: r.number, total: '64.50', lines: '64.50', tax_total: '9.84', subtotal: '54.66', paid: '64.50',
      cost: '29.0000', cash: '64.50'
    })
    expect(await onHand(id)).toBe('7.000')
  })

  it('SV14: the same client request id sent twice at once gives one sale and one stock exit', async () => {
    const id = await product()
    const clientRequestId = crypto.randomUUID()
    const [a, b] = await Promise.all([sell({ clientRequestId, lines: [line(id, '3')] }), sell({ clientRequestId, lines: [line(id, '3')] })])
    expect(a.id).toBe(b.id)
    expect([a.replayed, b.replayed].sort()).toEqual([false, true])
    expect(await onHand(id)).toBe('17.000')
  })

  it('INV4: a sale cannot take reserved stock; nothing is left behind when it fails', async () => {
    const id = await product()
    await uow.run({ tenantId: A, userId: OWNER }, (tx) =>
      reserveStock(makeReservationPorts(tx), { productId: id, qty: Quantity.of('15'), sourceType: 'quote', sourceId: crypto.randomUUID() }))
    await expect(sell({ lines: [line(id, '6')] })).rejects.toThrow('Stock insuficiente para Venta')
    expect(await onHand(id)).toBe('20.000')
    await sell({ lines: [line(id, '5')] })
    expect(await onHand(id)).toBe('15.000')
  })

  it('permissions and payment: manual price without permission, unknown method and payments that do not add up are rejected', async () => {
    const id = await product()
    await expect(sell({ can: { adjust: false, onBehalf: false, approve: false }, lines: [line(id, '1', { priceUnit: '4', reason: 'x' })] }, CASHIER))
      .rejects.toThrow('Tu rol no permite descuento')
    await expect(sell({ lines: [line(id, '1')], paymentMethod: 'bitcoin' })).rejects.toThrow('Método de pago no reconocido')
    await expect(sell({ lines: [line(id, '1')], payments: [{ method: 'yape', amount: Money.of('4.99') }] })).rejects.toThrow('no suman')
    await expect(sell({ can: { adjust: false, onBehalf: false, approve: false }, soldBy: OWNER, lines: [line(id, '1')] }, CASHIER))
      .rejects.toThrow('a nombre de otro vendedor')
    expect(await onHand(id)).toBe('20.000')
  })

  const cash = <T>(fn: (...ports: [ReturnType<typeof makeCashPorts>]) => Promise<T>) =>
    uow.run({ tenantId: A, userId: MANAGER }, (tx) => fn(makeCashPorts(tx, A)))

  it('SV13: closing gives opening + cash sales + cash in − cash out, and the difference against the count', async () => {
    const id = await product()
    const { id: session } = await cash((p) => openCashSession(p, { openingAmount: Money.of('50') }))
    sessions.push(session)
    await expect(cash((p) => openCashSession(p, { openingAmount: Money.of('1') }))).rejects.toThrow('Ya tienes una caja abierta')
    await sell({ lines: [line(id, '2')], payments: [{ method: 'efectivo', amount: Money.of('10'), received: Money.of('20') }] }, MANAGER)
    await sell({ lines: [line(id, '1')], paymentMethod: 'yape' }, MANAGER)
    await cash((p) => recordCashMovement(p, { type: 'cash_out', amount: Money.of('7.50'), reason: 'Movilidad' }))
    const r = await cash((p) => closeCashSession(p, { countedAmount: Money.of('52') }))
    expect([r.expected.toString(), r.difference.toString()]).toEqual(['52.50', '-0.50'])
  })

  it('a close racing a cash sale leaves the sale fully inside or fully outside the session', async () => {
    const id = await product()
    const { id: session } = await cash((p) => openCashSession(p, { openingAmount: Money.of('0') }))
    sessions.push(session)
    const [sale, closed] = await Promise.all([
      sell({ lines: [line(id, '1')] }, MANAGER),
      cash((p) => closeCashSession(p, { countedAmount: Money.of('0') }))
    ])
    const [row] = await admin`select cash_session_id from public.sales where id = ${sale.id}`
    expect(closed.expected.toString()).toBe(row!.cash_session_id === session ? '5.00' : '0.00')
  })
})
