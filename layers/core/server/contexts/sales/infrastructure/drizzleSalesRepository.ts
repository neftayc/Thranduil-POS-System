import { and, eq, sql } from 'drizzle-orm'

import {
  cashMovements, paymentMethodCatalog, saleItems, salePayments, saleReturnItems, saleReturns, sales, tenantSettings
} from '../../../shared/infrastructure/db/schema'
import type { Tx } from '../../../shared/infrastructure/unitOfWork'
import { Money } from '../../../shared/domain/money'
import { Quantity } from '../../../shared/domain/quantity'
import type { SalesRepository } from '../application/ports'

const tenant = sql`public.current_tenant()`
const user = sql`nullif(current_setting('app.user_id', true), '')::uuid`

export const makeDrizzleSalesRepository = (tx: Tx): SalesRepository => ({
  async findByClientRequest(clientRequestId) {
    const [row] = await tx.select({ id: sales.id, series: sales.series, number: sales.number }).from(sales)
      .where(and(eq(sales.tenantId, tenant), eq(sales.clientRequestId, clientRequestId)))
    return row ? { id: row.id, series: row.series, number: row.number === null ? null : String(row.number) } : null
  },

  async saleLines(saleId) {
    const rows = await tx.select({ productId: saleItems.productId, unitName: saleItems.unitName, factor: saleItems.factorToBase, qty: saleItems.qtyUom })
      .from(saleItems).where(eq(saleItems.saleId, saleId))
    return rows.map((r) => ({ productId: r.productId, unitName: r.unitName, isBase: Quantity.of(r.factor).equals(Quantity.of('1')), qty: Quantity.of(r.qty) }))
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

  async insertCashMovement(sessionId, m) {
    await tx.insert(cashMovements).values({
      sessionId, saleId: m.saleId, returnId: m.returnId ?? null, type: m.type, amount: m.amount.toNumericString(), createdBy: user
    })
  },

  async setNumber(saleId, series, number) {
    await tx.update(sales).set({ series, number: sql`${number}::bigint` }).where(and(eq(sales.tenantId, tenant), eq(sales.id, saleId)))
  },

  async lockSale(saleId) {
    const [sale] = await tx.execute<{ id: string; status: 'issued' | 'voided'; total: string; location_id: string; cash_session_id: string | null; session_open: boolean; cash: string }>(sql`
      select s.id, s.status, s.total::text, s.location_id, s.cash_session_id, coalesce(cs.status = 'open', false) as session_open,
             (select coalesce(sum(amount), 0)::text from public.cash_movements where sale_id = s.id and type = 'sale_cash') as cash
      from public.sales s left join public.cash_sessions cs on cs.id = s.cash_session_id
      where s.tenant_id = ${tenant} and s.id = ${saleId}
      for update of s`)
    if (!sale) return null
    const lines = await tx.execute<{ id: string; qty: string; factor: string; total: string; returned: string; refunded: string }>(sql`
      select i.id, i.qty::text, coalesce(i.factor_to_base, 1)::text as factor, i.total::text,
             coalesce(sum(r.qty), 0)::text as returned, coalesce(sum(r.amount), 0)::text as refunded
      from public.sale_items i left join public.sale_return_items r on r.sale_item_id = i.id
      where i.tenant_id = ${tenant} and i.sale_id = ${saleId}
      group by i.id order by i.created_at, i.id`)
    return {
      id: sale.id, status: sale.status, total: Money.of(sale.total), locationId: sale.location_id, cashSessionId: sale.cash_session_id,
      cashSessionOpen: sale.session_open, cash: Money.of(sale.cash),
      lines: lines.map((l) => ({
        id: l.id, qtyBase: Quantity.of(l.qty), factor: l.factor, total: Money.of(l.total), returnedBase: Quantity.of(l.returned),
        refunded: Money.of(l.refunded)
      }))
    }
  },

  async markVoided(saleId, reason) {
    await tx.update(sales).set({ status: 'voided', voidedAt: sql`now()`, voidedBy: user, voidReason: reason })
      .where(and(eq(sales.tenantId, tenant), eq(sales.id, saleId)))
  },

  async findReturnByClientRequest(clientRequestId) {
    const [row] = await tx.select({ id: saleReturns.id }).from(saleReturns)
      .where(and(eq(saleReturns.tenantId, tenant), eq(saleReturns.clientRequestId, clientRequestId)))
    return row?.id ?? null
  },

  async insertReturn(h) {
    const rows = await tx.insert(saleReturns).values({
      saleId: h.saleId, series: h.series, number: sql`${h.number}::bigint`, reason: h.reason, total: h.total.toNumericString(),
      refundMethod: h.refundMethod, cashSessionId: h.cashSessionId, clientRequestId: h.clientRequestId, createdBy: user
    }).onConflictDoNothing({ target: [saleReturns.tenantId, saleReturns.clientRequestId] }).returning({ id: saleReturns.id })
    return rows[0]?.id ?? null
  },

  async insertReturnLine(returnId, l) {
    await tx.insert(saleReturnItems).values({ returnId, saleItemId: l.saleItemId, qty: l.qtyBase.toNumericString(), amount: l.amount.toNumericString() })
  }
})
