import { inArray, and, eq, sql } from 'drizzle-orm'

import { applyManualAdjustment, computeLineTax, makePricingPorts, resolvePrices, type TaxCategory } from '../../pricing'
import { Money } from '../../../shared/domain/money'
import { Quantity } from '../../../shared/domain/quantity'
import { products, tenantSettings } from '../../../shared/infrastructure/db/schema'
import type { Tx } from '../../../shared/infrastructure/unitOfWork'
import type { ItemKind, SalesPorts } from '../application/ports'

const tenant = sql`public.current_tenant()`

/** Prices a cart with the pricing context: resolvePrice, the authorised manual adjustment and the tax per line. */
export const makeSalePricing = (tx: Tx, tenantId: string): SalesPorts['pricing'] => ({
  async price(lines, customerId, canAdjust) {
    const ids = [...new Set(lines.map((l) => l.productId))]
    const [resolved, kinds, [settings]] = await Promise.all([
      resolvePrices(makePricingPorts(tx, tenantId), {
        lines: lines.map((l) => ({ productId: l.productId, unit: l.unitName, qty: l.qty.toNumericString() })), customerId
      }),
      tx.select({ id: products.id, kind: products.itemKind, tax: products.taxCategory }).from(products)
        .where(and(eq(products.tenantId, tenant), inArray(products.id, ids))),
      tx.select({ rate: tenantSettings.defaultTaxRate, included: tenantSettings.priceIncludesTax }).from(tenantSettings)
        .where(eq(tenantSettings.tenantId, tenant))
    ])
    const byId = new Map(kinds.map((k) => [k.id, k]))
    const taxSettings = { rate: settings?.rate ?? '0.18', priceIncludesTax: settings?.included ?? true }
    return lines.map((line, i) => {
      const auto = resolved[i]!
      const product = byId.get(line.productId)!
      const price = applyManualAdjustment(auto, {
        pct: line.discountPct, amount: line.discountAmount, explicitPrice: line.priceUnit, reason: line.reason
      }, canAdjust)
      const tax = computeLineTax(Money.of(price.finalPriceUom).lineAmount(line.qty), product.tax as TaxCategory, taxSettings)
      return {
        productId: line.productId, kind: product.kind as ItemKind, unitName: auto.unit, factor: auto.factor,
        qtyUom: line.qty, qtyBase: Quantity.of(auto.qtyBase), autoPriceUom: price.autoPriceUom,
        finalPriceUom: price.finalPriceUom, finalPriceBase: price.finalPriceBase, pricingSource: auto.source,
        pricingDetail: { ruleType: auto.ruleType, appliedRuleIds: auto.appliedRuleIds, customerGroup: auto.customerGroup },
        discountPct: price.adjusted ? (line.discountPct ?? '0') : '0', discountAmount: price.adjusted ? (line.discountAmount ?? '0') : '0',
        reason: price.adjusted ? (line.reason?.trim() || null) : null,
        total: tax.total, taxRate: tax.rate, taxAmount: tax.taxAmount
      }
    })
  }
})
