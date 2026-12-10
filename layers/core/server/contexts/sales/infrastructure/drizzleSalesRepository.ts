import { and, eq, sql } from 'drizzle-orm'

import {
  cashMovements, cashSessions, paymentMethodCatalog, saleItems, salePayments, sales, tenantSettings
} from '../../../shared/infrastructure/db/schema'
import type { Tx } from '../../../shared/infrastructure/unitOfWork'
import type { SalesRepository } from '../application/ports'

const tenant = sql`public.current_tenant()`
const user = sql`nullif(current_setting('app.user_id', true), '')::uuid`

export const makeDrizzleSalesRepository = (tx: Tx): SalesRepository => ({
  async findByClientRequest(clientRequestId) {
    const [row] = await tx.select({ id: sales.id, series: sales.series, number: sales.number }).from(sales)
      .where(and(eq(sales.tenantId, tenant), eq(sales.clientRequestId, clientRequestId)))
    return row ? { id: row.id, series: row.series, number: row.number === null ? null : String(row.number) } : null
  },

  async activePaymentMethods() {
    const rows = await tx.select({ code: paymentMethodCatalog.code }).from(paymentMethodCatalog)
      .where(and(eq(paymentMethodCatalog.tenantId, tenant), eq(paymentMethodCatalog.active, true)))
    return new Set(rows.map((r) => r.code))
  },

  async isActiveMember(userId) {
    const [row] = await tx.execute<{ role: string | null }>(sql`select public.membership_role(${userId}, ${tenant}) as role`)
    return Boolean(row?.role)
  },

  async cashSessionsRequired() {
    const [row] = await tx.select({ required: tenantSettings.cashSessionsRequired }).from(tenantSettings)
      .where(eq(tenantSettings.tenantId, tenant))
    return row?.required ?? false
  },

  async openCashSession() {
    const [row] = await tx.select({ id: cashSessions.id }).from(cashSessions).where(and(
      eq(cashSessions.tenantId, tenant), eq(cashSessions.userId, user), eq(cashSessions.status, 'open'),
      eq(cashSessions.locationId, sql`public.default_location_id(${tenant})`)
    )).for('share')
    return row?.id ?? null
  },

  async insertSale(h) {
    const rows = await tx.insert(sales).values({
      locationId: sql`public.default_location_id(${tenant})`, customerId: h.customerId, paymentMethod: h.paymentMethod, createdBy: user, soldBy: h.soldBy, approvedBy: h.approvedBy,
      total: h.total.toNumericString(), subtotal: h.subtotal.toNumericString(), taxTotal: h.taxTotal.toNumericString(),
      source: h.source, sourceId: h.sourceId, cashSessionId: h.cashSessionId, clientRequestId: h.clientRequestId
    }).onConflictDoNothing({ target: [sales.tenantId, sales.clientRequestId] }).returning({ id: sales.id })
    return rows[0]?.id ?? null
  },

  async insertLine(saleId, l) {
    const [row] = await tx.insert(saleItems).values({
      saleId, productId: l.productId, itemKind: l.kind, unitName: l.unitName, qtyUom: l.qtyUom.toNumericString(),
      factorToBase: l.factor, qty: l.qtyBase.toNumericString(), priceUnitUom: l.finalPriceUom, priceUnit: l.finalPriceBase,
      autoPriceUnit: l.autoPriceUom, pricingSource: l.pricingSource, pricingDetail: l.pricingDetail,
      manualDiscountPct: l.discountPct, manualDiscountAmount: l.discountAmount, manualDiscountReason: l.reason,
      total: l.total.toNumericString(), taxRate: l.taxRate, taxAmount: l.taxAmount.toNumericString()
    }).returning({ id: saleItems.id })
    return row!.id
  },

  async insertPayments(saleId, payments) {
    await tx.insert(salePayments).values(payments.map((p) => ({ saleId, method: p.method, amount: p.amount.toNumericString() })))
  },

  async insertCashMovement(sessionId, saleId, amount) {
    await tx.insert(cashMovements).values({ sessionId, saleId, type: 'sale_cash', amount: amount.toNumericString(), createdBy: user })
  },

  async setNumber(saleId, series, number) {
    await tx.update(sales).set({ series, number: sql`${number}::bigint` }).where(and(eq(sales.tenantId, tenant), eq(sales.id, saleId)))
  }
})
