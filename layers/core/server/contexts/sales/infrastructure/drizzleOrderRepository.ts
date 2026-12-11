import { and, eq, sql } from 'drizzle-orm'

import { Money } from '../../../shared/domain/money'
import { Quantity } from '../../../shared/domain/quantity'
import { salesOrderItems, salesOrders, tenantSettings } from '../../../shared/infrastructure/db/schema'
import type { Tx } from '../../../shared/infrastructure/unitOfWork'
import type { ItemKind, OrderRepository, StoredOrder } from '../application/ports'

const tenant = sql`public.current_tenant()`
const user = sql`nullif(current_setting('app.user_id', true), '')::uuid`
const o = salesOrders
const i = salesOrderItems

export const makeDrizzleOrderRepository = (tx: Tx): OrderRepository => ({
  async reservationHours() {
    const [row] = await tx.select({ hours: tenantSettings.orderReservationHours }).from(tenantSettings).where(eq(tenantSettings.tenantId, tenant))
    return row?.hours ?? 48
  },

  async insert(h) {
    const [row] = await tx.insert(o).values({
      orderCode: h.code, customerId: h.customerId, paymentMethod: h.paymentMethod, notes: h.notes, total: h.total.toNumericString(),
      expiresAt: h.expiresAt.toISOString(), createdBy: user, soldBy: user
    }).returning({ id: o.id })
    return row!.id
  },

  async insertLine(orderId, l) {
    await tx.insert(i).values({
      orderId, productId: l.productId, itemKind: l.kind, unitName: l.unitName, qtyUom: l.qtyUom.toNumericString(),
      factorToBase: l.factor, qtyBase: l.qtyBase.toNumericString(), autoPriceUnit: l.autoPriceUom, priceUnitUom: l.finalPriceUom,
      priceUnitBase: l.finalPriceBase, pricingSource: l.pricingSource, pricingDetail: l.pricingDetail, manualDiscountPct: l.discountPct,
      manualDiscountAmount: l.discountAmount, manualDiscountReason: l.reason, total: l.total.toNumericString(), taxRate: l.taxRate,
      taxAmount: l.taxAmount.toNumericString()
    })
  },

  async lock(orderId) {
    const [order] = await tx.select().from(o).where(and(eq(o.tenantId, tenant), eq(o.id, orderId))).for('update')
    if (!order) return null
    const rows = await tx.select().from(i).where(and(eq(i.tenantId, tenant), eq(i.orderId, orderId))).orderBy(i.createdAt, i.id)
    return {
      id: order.id, status: order.status as StoredOrder['status'], paidSaleId: order.paidSaleId, customerId: order.customerId,
      paymentMethod: order.paymentMethod, soldBy: order.soldBy ?? order.createdBy!,
      lines: rows.map((r) => ({
        productId: r.productId, kind: r.itemKind as ItemKind, unitName: r.unitName ?? '', factor: r.factorToBase,
        qtyUom: Quantity.of(r.qtyUom), qtyBase: Quantity.of(r.qtyBase!), autoPriceUom: r.autoPriceUnit, finalPriceUom: r.priceUnitUom,
        finalPriceBase: r.priceUnitBase!, pricingSource: r.pricingSource ?? 'order', pricingDetail: (r.pricingDetail ?? {}) as Record<string, unknown>,
        discountPct: r.manualDiscountPct, discountAmount: r.manualDiscountAmount, reason: r.manualDiscountReason,
        total: Money.of(r.total), taxRate: r.taxRate ?? '0', taxAmount: Money.of(r.taxAmount ?? '0')
      }))
    }
  },

  async markPaid(orderId, saleId) {
    await tx.update(o).set({ status: 'paid', paidSaleId: saleId, paidAt: sql`now()`, updatedAt: sql`now()` })
      .where(and(eq(o.tenantId, tenant), eq(o.id, orderId)))
  },

  async markCancelled(orderId, reason) {
    await tx.update(o).set({ status: 'cancelled', cancelledAt: sql`now()`, cancelledBy: user, cancelReason: reason, updatedAt: sql`now()` })
      .where(and(eq(o.tenantId, tenant), eq(o.id, orderId)))
  }
})
