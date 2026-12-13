import { and, eq, sql } from 'drizzle-orm'

import { Quantity } from '../../../shared/domain/quantity'
import { stockReservations } from '../../../shared/infrastructure/db/schema'
import type { Tx } from '../../../shared/infrastructure/unitOfWork'
import type { ReservationRepository } from '../application/ports'

const tenant = sql`public.current_tenant()`
const user = sql`nullif(current_setting('app.user_id', true), '')::uuid`
const r = stockReservations
const live = and(eq(r.tenantId, tenant), eq(r.status, 'active'))
const counts = sql`status = 'active' and (expires_at is null or expires_at > now())`
const reservedSql = (productId: string, locationId: string) => sql`(
  select coalesce(sum(qty_base), 0) from public.stock_reservations
  where tenant_id = ${tenant} and product_id = ${productId} and location_id = ${locationId} and ${counts})`

export const makeDrizzleReservationRepository = (tx: Tx): ReservationRepository => ({
  async reserved(productId, locationId) {
    const [row] = await tx.execute<{ qty: string }>(sql`select ${reservedSql(productId, locationId)}::text as qty`)
    return Quantity.of(row!.qty)
  },

  async stock(productId, locationId) {
    const [row] = await tx.execute<{ on_hand: string | null; reserved: string }>(sql`
      select (select stock_on_hand from public.inventory_balances
              where tenant_id = ${tenant} and product_id = ${productId} and location_id = ${locationId})::text as on_hand,
             ${reservedSql(productId, locationId)}::text as reserved`)
    return { onHand: Quantity.of(row!.on_hand ?? '0', { allowNegative: true }), reserved: Quantity.of(row!.reserved) }
  },

  async insert(v) {
    const [row] = await tx.insert(r).values({
      productId: v.productId, locationId: v.locationId, qtyBase: v.qty.toNumericString(), sourceType: v.sourceType,
      sourceId: v.sourceId, expiresAt: v.expiresAt?.toISOString() ?? null, createdBy: user
    }).returning({ id: r.id })
    return row!.id
  },

  async close(id, status) {
    const rows = await tx.update(r).set({ status, updatedAt: sql`now()` }).where(and(live, eq(r.id, id))).returning({ id: r.id })
    return rows.length > 0
  },

  async activeOf(sourceType, sourceId) {
    const rows = await tx.select({ id: r.id }).from(r).where(and(live, eq(r.sourceType, sourceType), eq(r.sourceId, sourceId)))
    return rows.map((row) => row.id)
  },

  async reservedByProduct(locationId, except) {
    const rows = await tx.execute<{ product_id: string; qty: string }>(sql`
      select product_id, sum(qty_base)::text as qty from public.stock_reservations
      where tenant_id = ${tenant} and location_id = ${locationId} and ${counts}
        ${except ? sql`and not (source_type = ${except.sourceType} and source_id = ${except.sourceId})` : sql``}
      group by product_id`)
    return new Map(rows.map((row) => [row.product_id, Quantity.of(row.qty)]))
  }
})
