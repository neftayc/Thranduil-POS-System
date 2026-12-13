import postgres from 'postgres'
import { afterAll, describe, expect, it } from 'vitest'

import { makeReservationPorts, receive, reserveStock } from '../../../layers/core/server/contexts/inventory'
import {
  cancelOrder, closeCashSession, createOrder, makeCashPorts, makeSalesPorts, openCashSession, payOrder, recordCashMovement, registerReturn, registerSale, voidSale,
  type RegisterSaleInput
} from '../../../layers/core/server/contexts/sales'
import { Money } from '../../../layers/core/server/shared/domain/money'
import { SaleRejectedByPosError } from '../../../layers/modules/agent/server/application/contracts'
import { makeDomainSaleExecutor } from '../../../layers/modules/agent/server/infrastructure/domainSaleExecutor'
import { makeStockHolds } from '../../../layers/modules/agent/server/infrastructure/stockHolds'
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
    const orders = (await admin`select distinct order_id from public.sales_order_items where product_id = any(${created}::uuid[])`).map((o) => o.order_id)
    const ids = sales.map((s) => s.sale_id)
    await admin`delete from public.outbox_events where payload->>'saleId' = any(${ids}::text[])`
    await admin`delete from public.outbox_events where type = 'CashSessionClosed' and payload->>'sessionId' = any(${sessions}::text[])`
    await admin`delete from public.cash_movements where sale_id = any(${ids}::uuid[]) or session_id = any(${sessions}::uuid[])`
    await admin`delete from public.sale_cost_allocations where sale_id = any(${ids}::uuid[])`
    await admin`delete from public.sale_returns where sale_id = any(${ids}::uuid[])`
    await admin`delete from public.sale_items where sale_id = any(${ids}::uuid[])`
    await admin`delete from public.outbox_events where type like 'Order%' and payload->>'orderId' = any(${orders}::text[])`
    await admin`update public.sales_orders set paid_sale_id = null where id = any(${orders}::uuid[])`
    await admin`delete from public.sales where id = any(${ids}::uuid[])`
    await admin`delete from public.sales_orders where id = any(${orders}::uuid[])`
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
    // F6-T11: one SaleRegistered per confirmed sale, none for the replay.
    const [e] = await admin`select count(*)::int as n from public.outbox_events where type = 'SaleRegistered' and payload->>'saleId' = ${a.id}`
    expect(e!.n).toBe(1)
    // The same id with another quantity is a different sale: rejected, and nothing else leaves stock.
    await expect(sell({ clientRequestId, lines: [line(id, '4')] })).rejects.toThrow('otro contenido')
    expect(await onHand(id)).toBe('17.000')
  })

  it('INV4: a sale cannot take reserved stock; nothing is left behind when it fails', async () => {
    const id = await product()
    await uow.run({ tenantId: A, userId: OWNER }, (tx) =>
      reserveStock(makeReservationPorts(tx), { productId: id, qty: Quantity.of('15'), sourceType: 'quote', sourceId: crypto.randomUUID() }))
    const before = await admin`select count(*)::int as n from public.outbox_events where type = 'SaleRegistered'`
    await expect(sell({ lines: [line(id, '6')] })).rejects.toThrow('Stock insuficiente para Venta')
    const after = await admin`select count(*)::int as n from public.outbox_events where type = 'SaleRegistered'`
    // F6-T11: a rolled back sale leaves no event.
    expect([await onHand(id), after[0]!.n]).toEqual(['20.000', before[0]!.n])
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

  const run = <T>(fn: (...ports: [ReturnType<typeof makeSalesPorts>]) => Promise<T>, userId = OWNER) =>
    uow.run({ tenantId: A, userId }, (tx) => fn(makeSalesPorts(tx, A)))
  const hold = (id: string, qty: string, userId = CASHIER) =>
    run((p) => createOrder(p, { canAdjust: false, paymentMethod: 'efectivo', lines: [line(id, qty)] }), userId)
  const reserved = async (id: string) =>
    String((await admin`select coalesce(sum(qty_base), 0::numeric(12,3))::text as q from public.stock_reservations where product_id = ${id} and status = 'active'`)[0]!.q)

  it('SV15: an order agreed at 5.00 is charged at 5.00 after the price rises, once, with its seller, consuming its reservation', async () => {
    const id = await product()
    const order = await hold(id, '4')
    expect(order.code).toMatch(/^P001-\d{6}$/)
    expect(await reserved(id)).toBe('4.000')
    await admin`update public.product_prices set sale_price = 6, regular_price = 6 where product_id = ${id}`
    const [a, b] = await Promise.all([
      run((p) => payOrder(p, { orderId: order.id, userId: OWNER, can: { approve: false } })),
      run((p) => payOrder(p, { orderId: order.id, userId: OWNER, can: { approve: false } }))
    ])
    expect(a.id).toBe(b.id)
    const [s] = await admin`select total::text, sold_by, source from public.sales where id = ${a.id}`
    expect({ ...s }).toEqual({ total: '20.00', sold_by: CASHIER, source: 'order' })
    expect([await onHand(id), await reserved(id)]).toEqual(['16.000', '0.000'])
  })

  it('INV4: an order reserves its stock against other sales; cancelling keeps the order and releases it', async () => {
    const id = await product()
    const order = await hold(id, '18')
    await expect(sell({ lines: [line(id, '3')] })).rejects.toThrow('Stock insuficiente para Venta')
    await run((p) => cancelOrder(p, { orderId: order.id, reason: 'Cliente desistió' }))
    const [o] = await admin`select status, cancel_reason from public.sales_orders where id = ${order.id}`
    expect({ ...o }).toEqual({ status: 'cancelled', cancel_reason: 'Cliente desistió' })
    expect(await reserved(id)).toBe('0.000')
    await sell({ lines: [line(id, '3')] })
    await expect(run((p) => payOrder(p, { orderId: order.id, userId: OWNER, can: { approve: false } }))).rejects.toThrow('ya no está abierto')
  })

  const layersOf = async (id: string) =>
    (await admin`select source, qty_remaining::text as q, cost_unit::text as c from public.stock_cost_layers
                 where product_id = ${id} and source = 'return' order by cost_unit`).map((l) => `${l.q}@${l.c}`)

  it('SV12: voiding a cash sale gives back every unit at its original cost and the cash, once', async () => {
    const id = await product()
    const { id: session } = await cash((p) => openCashSession(p, { openingAmount: Money.of('20') }))
    sessions.push(session)
    const sale = await sell({ lines: [line(id, '12')] }, MANAGER)
    await run((p) => voidSale(p, { saleId: sale.id, reason: 'Error de cobro' }), MANAGER)
    await expect(run((p) => voidSale(p, { saleId: sale.id, reason: 'Otra vez' }), MANAGER)).rejects.toThrow('Solo se anula')
    expect([await onHand(id), await layersOf(id)]).toEqual(['20.000', ['10.000@2.0000', '2.000@3.0000']])
    const r = await cash((p) => closeCashSession(p, { countedAmount: Money.of('20') }))
    expect(r.expected.toString()).toBe('20.00')
  })

  it('SV11 / DP6-9: partial returns refund in proportion up to the line total, never more; a sale with returns is not voided', async () => {
    const id = await product()
    const sale = await sell({ lines: [line(id, '3')], paymentMethod: 'yape' })
    const [item] = await admin`select id from public.sale_items where sale_id = ${sale.id}`
    const give = (qty: string, clientRequestId: string | null = null) => run((p) => registerReturn(p, {
      saleId: sale.id, reason: 'Defectuoso', refundMethod: 'yape', clientRequestId, lines: [{ saleItemId: String(item!.id), qty: Quantity.of(qty) }]
    }))
    // The same return sent twice at once is registered once; the twin answers with it.
    const key = crypto.randomUUID()
    const [first, twin] = await Promise.all([give('1', key), give('1', key)])
    expect([first.id === twin.id, [first.replayed, twin.replayed].filter(Boolean).length]).toEqual([true, 1])
    await expect(run((p) => voidSale(p, { saleId: sale.id, reason: 'x' }))).rejects.toThrow('Solo se anula')
    await give('2')
    await expect(give('1')).rejects.toThrow('supera')
    const [t] = await admin`select coalesce(sum(total), 0)::text as refunded from public.sale_returns where sale_id = ${sale.id}`
    expect([t!.refunded, await onHand(id), await layersOf(id)]).toEqual(['15.00', '20.000', ['1.000@2.0000', '2.000@2.0000']])
  })

  it('F6-T10: the agent registers through registerSale; retrying the same operation does not duplicate the sale', async () => {
    const id = await product()
    const execute = makeDomainSaleExecutor({ user: { id: OWNER, role: 'owner' }, authorize: async () => null, tenantId: async () => A, uow, log: () => {} })
    const draft = { customer_id: null, payment_method: 'yape', currency: 'PEN', total: 10, items: [
      { product_id: id, name: 'Venta', qty: 2, unit_name: 'unidad', price_unit: 5, factor: 1, total: 10 }
    ] }
    const operation = crypto.randomUUID()
    const first = await execute(draft, async () => {}, operation)
    const retry = await execute(draft, async () => {}, operation)
    expect(retry.saleId).toBe(first.saleId)
    const [s] = await admin`select source, series, total::text from public.sales where id = ${first.saleId}`
    expect([{ ...s }, await onHand(id)]).toEqual([{ source: 'agent', series: 'T001', total: '10.00' }, '18.000'])
    await expect(execute({ ...draft, payment_method: 'bitcoin' }, async () => {}, crypto.randomUUID())).rejects.toBeInstanceOf(SaleRejectedByPosError)
  })

  it('F6-T10: a venta por confirmar holds its stock against the POS; confirming sells it, cancelling releases it', async () => {
    const id = await product()
    const holds = makeStockHolds(async () => ({ tenantId: A, userId: OWNER }), { uow })
    const execute = makeDomainSaleExecutor({ user: { id: OWNER, role: 'owner' }, authorize: async () => null, tenantId: async () => A, uow, log: () => {} })
    const statuses = async (op: string) =>
      (await admin`select status from public.stock_reservations where source_type = 'agent_operation' and source_id = ${op} order by status`).map((r) => r.status)
    const expiresAt = Date.now() + 3_600_000

    // Held twice (a retry or a correction): one active reservation.
    const op = crypto.randomUUID()
    await holds.hold(op, [{ product_id: id, qty: 15 }], expiresAt)
    expect(await holds.hold(op, [{ product_id: id, qty: 15 }], expiresAt)).toEqual([{ product_id: id, qty: 15 }])
    expect(await statuses(op)).toEqual(['active', 'released'])
    expect([(await holds.reserved(null)).get(id), (await holds.reserved(op)).get(id)]).toEqual([15, undefined])
    await expect(sell({ lines: [line(id, '6')] })).rejects.toThrow('Stock insuficiente para Venta')

    // Confirmed: the sale consumes the operation's reservation in its own transaction.
    await execute({ customer_id: null, payment_method: 'yape', currency: 'PEN', total: 75, items: [
      { product_id: id, name: 'Venta', qty: 15, unit_name: 'unidad', price_unit: 5, factor: 1, total: 75 }
    ] }, async () => {}, op)
    expect([await onHand(id), await statuses(op)]).toEqual(['5.000', ['consumed', 'released']])

    // Cancelled: the units go back to the POS.
    const other = crypto.randomUUID()
    await holds.hold(other, [{ product_id: id, qty: 5 }], expiresAt)
    await expect(sell({ lines: [line(id, '5')] })).rejects.toThrow('Stock insuficiente para Venta')
    await holds.release(other)
    await sell({ lines: [line(id, '5')] })
    expect([await onHand(id), await statuses(other)]).toEqual(['0.000', ['released']])
  })
})
