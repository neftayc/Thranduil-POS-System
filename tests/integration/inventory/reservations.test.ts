import postgres from 'postgres'
import { afterAll, describe, expect, it } from 'vitest'

import {
  consumeReservation, getStock, makeReservationPorts, receive, releaseReservation, reserveStock, sweepReservations
} from '../../../layers/core/server/contexts/inventory'
import type { ReservationPorts } from '../../../layers/core/server/contexts/inventory'
import { Quantity } from '../../../layers/core/server/shared/domain/quantity'
import { createDb } from '../../../layers/core/server/shared/infrastructure/db/client'
import { createUnitOfWork } from '../../../layers/core/server/shared/infrastructure/unitOfWork'

// F5-T10: persistent reservations under real parallel connections. These tests commit; their rows are removed after.
const url = process.env.DATABASE_URL
const A = '00000000-0000-0000-0000-000000000001'
const OWNER = '00000001-0000-4000-8000-000000000001'

describe.skipIf(!url)('stock reservations', () => {
  const { db, close } = createDb(url ?? 'postgresql://unused@127.0.0.1:1/x', { max: 10 })
  const uow = createUnitOfWork(() => db)
  const admin = postgres(process.env.DATABASE_ADMIN_URL ?? 'postgresql://postgres:postgres@127.0.0.1:54322/postgres', { max: 1 })
  const created: string[] = []

  const run = <T>(fn: (_ports: ReservationPorts) => Promise<T>) =>
    uow.run({ tenantId: A, userId: OWNER }, (tx) => fn(makeReservationPorts(tx)))
  const reserve = (productId: string, qty: string, expiresAt: Date | null = null) =>
    run((p) => reserveStock(p, { productId, qty: Quantity.of(qty), sourceType: 'quote', sourceId: crypto.randomUUID(), expiresAt }))
  const stock = async (id: string) => {
    const s = await run((p) => getStock(p, id))
    return { onHand: s.onHand.toNumericString(), reserved: s.reserved.toNumericString(), available: s.available.toNumericString() }
  }
  const product = async (qty: string) => {
    const [p] = await admin`insert into public.products (tenant_id, sku, name, unit)
                            values (${A}, ${'CHAR-RS-' + crypto.randomUUID().slice(0, 8)}, 'Reservas', 'unidad') returning id`
    const id = String(p!.id)
    created.push(id)
    await run(async (ports) => {
      const loc = await ports.repo.defaultLocation()
      const balance = (await ports.repo.lockBalances([id], loc)).get(id)!
      await receive(ports, balance, loc, Quantity.of(qty), '1', { type: 'adjustment_in', refTable: 'test', refId: null }, { source: 'adjustment' })
    })
    return id
  }

  afterAll(async () => {
    await admin`delete from public.outbox_events where type = 'ReservationExpired' and payload->>'productId' = any(${created})`
    for (const t of ['stock_reservations', 'stock_movements', 'stock_cost_layers', 'inventory_balances']) {
      await admin.unsafe(`delete from public.${t} where product_id = any($1::uuid[])`, [created])
    }
    await admin`delete from public.products where id = any(${created}::uuid[])`
    await Promise.all([close(), admin.end({ timeout: 5 })])
  })

  it('INV4: two reservations at once for the last available units: only one is confirmed', async () => {
    const id = await product('5')
    await reserve(id, '3')
    const results = await Promise.allSettled([reserve(id, '2'), reserve(id, '2')])
    expect(results.map((r) => r.status).sort()).toEqual(['fulfilled', 'rejected'])
    expect((results.find((r) => r.status === 'rejected') as PromiseRejectedResult).reason.message).toBe('Stock insuficiente para Reservas')
    expect(await stock(id)).toEqual({ onHand: '5.000', reserved: '5.000', available: '0.000' })
  })

  it('releasing or consuming frees the units once; a closed reservation cannot be closed again', async () => {
    const id = await product('4')
    const [a, b] = [await reserve(id, '1'), await reserve(id, '2')]
    await run((p) => releaseReservation(p, a.id))
    await run((p) => consumeReservation(p, b.id))
    expect(await stock(id)).toEqual({ onHand: '4.000', reserved: '0.000', available: '4.000' })
    await expect(run((p) => releaseReservation(p, a.id))).rejects.toThrow('La reserva ya no está activa')
  })

  it('an expired reservation stops counting at once; the sweep marks it expired and publishes ReservationExpired', async () => {
    const id = await product('2')
    const { id: due } = await reserve(id, '2', new Date(Date.now() + 1000))
    expect((await stock(id)).available).toBe('0.000')
    await admin`update public.stock_reservations set expires_at = now() - interval '1 second' where id = ${due}`
    expect((await stock(id)).available).toBe('2.000')

    expect(await sweepReservations(db)).toBeGreaterThanOrEqual(1)
    const [row] = await admin`select r.status, (select count(*)::int from public.outbox_events
                                                where type = 'ReservationExpired' and payload->>'id' = ${due}) as events
                              from public.stock_reservations r where r.id = ${due}`
    expect({ ...row }).toEqual({ status: 'expired', events: 1 })
  })

  it('a service is not reserved', async () => {
    const [s] = await admin`insert into public.products (tenant_id, sku, name, unit, item_kind)
                            values (${A}, ${'CHAR-RS-' + crypto.randomUUID().slice(0, 8)}, 'Servicio', 'unidad', 'service') returning id`
    created.push(String(s!.id))
    await expect(reserve(String(s!.id), '1')).rejects.toThrow('Un servicio no tiene stock')
  })
})
