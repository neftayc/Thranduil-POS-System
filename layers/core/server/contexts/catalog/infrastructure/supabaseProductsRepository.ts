import { createError } from 'h3'

import type { ProductsPageResult, ProductsRepository } from '../application/productsPagePorts'
import { getSupabaseUserClient } from '../../../utils/supabase'

export const makeSupabaseProductsRepository = (accessToken: string): ProductsRepository => {
  const supabase = getSupabaseUserClient(accessToken)

  return {
    async getPage(): Promise<ProductsPageResult> {
      const [unitsRes, categoriesRes, productsRes] = await Promise.all([
        supabase.from('uom_catalog').select('code, label').eq('active', true).order('label'),
        supabase.from('product_categories').select('id, code, name').eq('active', true).order('sort_order').order('name'),
        supabase
          .from('product_catalog')
          .select(
            'id, sku, name, brand, category_id, category_code, category_name, product_type, barcode, unit, sale_price, stock_on_hand, avg_cost, last_purchase_cost, fifo_stock_qty, fifo_stock_value, fifo_next_cost, needs_presentation_setup, missing_purchase_units, min_stock, active, created_at'
          )
          .order('name')
      ])

      if (unitsRes.error) throw createError({ statusCode: 500, statusMessage: unitsRes.error.message })
      if (categoriesRes.error) throw createError({ statusCode: 500, statusMessage: categoriesRes.error.message })
      if (productsRes.error) throw createError({ statusCode: 500, statusMessage: productsRes.error.message })

      const products = productsRes.data || []
      const productIds = products
        .map((item: Record<string, unknown>) => String(item?.id || '').trim())
        .filter((id: string) => Boolean(id))

      const fifoNextQtyByProduct = new Map<string, number>()
      const fifoNextCostByProduct = new Map<string, number>()
      const fifoPendingByProduct = new Map<string, boolean>()
      const lastCostByProduct = new Map<string, number>()

      const normalize = (value: unknown) => String(value || '').trim().toLowerCase()
      const units = unitsRes.data || []
      const uomAliases = new Map<string, string>()
      for (const row of units as Record<string, unknown>[]) {
        const code = normalize((row as Record<string, unknown>)?.code)
        const label = normalize((row as Record<string, unknown>)?.label)
        if (!code) continue
        uomAliases.set(code, code)
        if (label) uomAliases.set(label, code)
        if (label) uomAliases.set(`${label}s`, code)
        uomAliases.set(`${code}s`, code)
      }
      const resolveUom = (value: unknown) => {
        const key = normalize(value)
        if (!key) return 'unidad'
        return uomAliases.get(key) || key
      }

      if (productIds.length) {
        const [conversionsRes, purchasesRes] = await Promise.all([
          supabase
            .from('product_unit_conversions')
            .select('product_id, unit_name, factor_to_base')
            .in('product_id', productIds)
            .eq('is_active', true),
          supabase
            .from('purchase_items')
            .select('id, product_id, unit_name, qty_uom, cost_unit_uom, total_cost, created_at, purchases (invoice_no, purchase_date, created_at)')
            .in('product_id', productIds)
        ])

        if (conversionsRes.error) throw createError({ statusCode: 500, statusMessage: conversionsRes.error.message })
        if (purchasesRes.error) throw createError({ statusCode: 500, statusMessage: purchasesRes.error.message })

        const factorByProductAndUnit = new Map<string, number>()
        for (const row of conversionsRes.data || []) {
          const productId = String((row as Record<string, unknown>)?.product_id || '').trim()
          const unitCode = resolveUom((row as Record<string, unknown>)?.unit_name)
          const factor = Number((row as Record<string, unknown>)?.factor_to_base || 0)
          if (!productId || !unitCode || !Number.isFinite(factor) || factor <= 0) continue
          factorByProductAndUnit.set(`${productId}::${unitCode}`, factor)
        }

        const baseUnitByProduct = new Map<string, string>()
        const stockByProduct = new Map<string, number>()
        for (const product of products) {
          const id = String((product as Record<string, unknown>)?.id || '').trim()
          if (!id) continue
          baseUnitByProduct.set(id, resolveUom((product as Record<string, unknown>)?.unit))
          stockByProduct.set(id, Math.max(0, Number((product as Record<string, unknown>)?.stock_on_hand || 0)))
        }

        type PurchaseLine = { qtyBase: number; costBase: number; orderKey: string }
        const purchasesByProduct = new Map<string, PurchaseLine[]>()
        const invoiceRank = (invoiceNo: string) => {
          const normalized = normalize(invoiceNo)
          if (normalized.includes('import-hoja1-tania-yucra-001')) return 0
          if (normalized.includes('import-hoja1-empresa-ayrampo-001')) return 1
          return 50
        }
        for (const row of purchasesRes.data || []) {
          const productId = String((row as Record<string, unknown>)?.product_id || '').trim()
          if (!productId) continue

          const qtyUom = Number((row as Record<string, unknown>)?.qty_uom || 0)
          if (!Number.isFinite(qtyUom) || qtyUom <= 0) continue

          const unitCode = resolveUom((row as Record<string, unknown>)?.unit_name)
          const baseUnit = baseUnitByProduct.get(productId) || 'unidad'
          const factor =
            unitCode === baseUnit ? 1 : Number(factorByProductAndUnit.get(`${productId}::${unitCode}`) || 0)
          if (!Number.isFinite(factor) || factor <= 0) continue

          const qtyBase = qtyUom * factor
          if (qtyBase <= 0) continue
          const totalCost = Number((row as Record<string, unknown>)?.total_cost || 0)
          const costUnitUom = Number((row as Record<string, unknown>)?.cost_unit_uom || 0)
          const costBase =
            totalCost > 0 ? totalCost / qtyBase : costUnitUom > 0 ? costUnitUom / factor : 0

          const purchaseDate = String(((row as Record<string, unknown>)?.purchases as Record<string, unknown>)?.purchase_date || '')
          const purchaseCreatedAt = String(((row as Record<string, unknown>)?.purchases as Record<string, unknown>)?.created_at || '')
          const invoiceNo = String(((row as Record<string, unknown>)?.purchases as Record<string, unknown>)?.invoice_no || '')
          const itemCreatedAt = String((row as Record<string, unknown>)?.created_at || '')
          const id = String((row as Record<string, unknown>)?.id || '')
          const rank = String(invoiceRank(invoiceNo)).padStart(3, '0')
          const orderKey = `${purchaseDate}|${purchaseCreatedAt}|${rank}|${invoiceNo}|${itemCreatedAt}|${id}`

          const list = purchasesByProduct.get(productId) || []
          list.push({ qtyBase, costBase, orderKey })
          purchasesByProduct.set(productId, list)
        }

        for (const productId of productIds) {
          const lines = (purchasesByProduct.get(productId) || []).sort((a, b) => a.orderKey.localeCompare(b.orderKey))
          const lastLine = lines.length ? lines[lines.length - 1] : null
          if (lastLine) {
            lastCostByProduct.set(productId, Number((lastLine.costBase || 0).toFixed(4)))
          }
          const purchasedTotal = lines.reduce((sum, line) => sum + Number(line.qtyBase || 0), 0)
          const stockCurrent = Number(stockByProduct.get(productId) || 0)
          const consumedBase = Math.max(0, purchasedTotal - stockCurrent)
          let remainingToConsume = consumedBase
          let nextQty = 0
          let nextCost = 0
          let isPending = false

          for (const line of lines) {
            const consume = Math.max(0, Math.min(line.qtyBase, remainingToConsume))
            const remaining = line.qtyBase - consume
            remainingToConsume = Math.max(0, remainingToConsume - line.qtyBase)
            if (remaining > 0.0005) {
              nextQty = remaining
              nextCost = line.costBase
              isPending = consumedBase > 0.0005 && remaining < line.qtyBase - 0.0005 && remaining < stockCurrent - 0.0005
              break
            }
          }
          fifoNextQtyByProduct.set(productId, Number(nextQty.toFixed(3)))
          fifoNextCostByProduct.set(productId, Number(nextCost.toFixed(4)))
          fifoPendingByProduct.set(productId, isPending)
        }
      }

      return {
        units: units,
        categories: categoriesRes.data || [],
        products: products.map((item: Record<string, unknown>) => ({
          ...item,
          last_purchase_cost:
            lastCostByProduct.get(String(item?.id || '').trim()) ?? Number(item?.last_purchase_cost || 0),
          fifo_next_cost:
            Number(fifoNextQtyByProduct.get(String(item?.id || '').trim()) || 0) > 0
              ? fifoNextCostByProduct.get(String(item?.id || '').trim()) ?? Number(item?.fifo_next_cost || 0)
              : Number(item?.fifo_next_cost || 0),
          fifo_next_qty: fifoNextQtyByProduct.get(String(item?.id || '').trim()) ?? 0,
          fifo_has_pending: fifoPendingByProduct.get(String(item?.id || '').trim()) ?? false
        }))
      }
    }
  }
}
