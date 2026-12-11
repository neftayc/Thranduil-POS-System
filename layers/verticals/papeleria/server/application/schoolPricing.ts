import { makePricingPorts, resolvePrices } from '../../../../core/server/contexts/pricing'
import type { ApiHandlerContext } from '../../../../core/server/shared/http/defineApiHandler'
import { getSupabaseAdminClient } from '../../../../core/server/utils/supabase'

type PricedItem = { qty?: number | string | null; brands?: { product?: { id: string; sale_price?: unknown; stock_on_hand?: unknown } | null }[] | null }

// Rows of the school reports as the admin client loads them (a brand's product is one row: products is to-one).
export type SchoolProduct = { id: string; sku?: string; name?: string; unit?: string; sale_price?: number | null; stock_on_hand?: number }
export type SchoolBrand = { id: string; brand?: string; is_default?: boolean | null; product?: SchoolProduct | null }
export type SchoolListItem = {
  id: string; item_description: string; qty: number | null; sort_order?: number; notes?: string | null; brands?: SchoolBrand[] | null
}
export type SchoolList = {
  id: string; year: number; active: boolean; notes: string | null
  institution: { name: string } | null; grade: { name: string; level: string } | null; section: { name: string } | null
  items: SchoolListItem[] | null
}

// F4-T9: school lists are valued at the price the POS would charge (§3.5): pricing.resolvePrices for each brand's
// product, in its base unit, for the quantity the item needs, with the business's default customer group, now.
// It replaces products.sale_price in the loaded items, so the valuation code stays as it was. F6-T12: the stock
// comes from product_catalog (the main location's balance, D20), not from the stale products.stock_on_hand.
export const priceSchoolItems = async ({ uow, tenantId }: Pick<ApiHandlerContext<unknown, unknown>, 'uow' | 'tenantId'>, items: readonly unknown[]) => {
  // Loaded with the untyped admin client: a brand's product is one row (products is to-one).
  const targets = (items as PricedItem[]).flatMap((item) =>
    (item.brands ?? []).flatMap((brand) => (brand.product ? [{ product: brand.product, qty: String(item.qty || 1) }] : [])))
  if (!targets.length) return
  const { data: stock } = await getSupabaseAdminClient().from('product_catalog_lite').select('id, stock_on_hand')
    .in('id', [...new Set(targets.map((t) => t.product.id))])
  const onHand = new Map((stock ?? []).map((p) => [p.id, Number(p.stock_on_hand) || 0]))
  targets.forEach((t) => { t.product.stock_on_hand = onHand.get(t.product.id) ?? 0 })
  const price = (lines: typeof targets) => uow.run((tx) =>
    resolvePrices(makePricingPorts(tx, tenantId), { lines: lines.map((t) => ({ productId: t.product.id, qty: t.qty })) }))
  // One batch; if a product cannot be priced (e.g. its base unit is inactive), each one alone, and the failing ones
  // keep sale_price, so one bad product does not break the whole report.
  const prices = await price(targets).catch(() => Promise.all(targets.map((t) => price([t]).then(([r]) => r, () => null))))
  targets.forEach((t, i) => { const r = prices[i]; if (r) t.product.sale_price = Number(r.priceUom) })
}

/**
 * F7-T10: the one brand rule of the school reports: the brand marked as default or, without one, the lowest id
 * (the database returns the brands in no guaranteed order).
 */
export const pickDefaultBrand = <T extends { id?: string; is_default?: boolean | null }>(brands?: T[] | null): T | undefined =>
  brands?.find((b) => b.is_default) ?? [...(brands ?? [])].sort((a, b) => String(a.id).localeCompare(String(b.id)))[0]

const MISSING_ITEMS_TOLERANCE_PCT = 0.2

/** Sets that can be completed when up to 20 % of the items (at most all but one) may be missing. */
export const completableSetsWithTolerance = (setsPerItem: number[], totalItems: number) => {
  if (!setsPerItem.length || totalItems <= 0) return 0
  const allowedMissingItems = Math.min(setsPerItem.length - 1, Math.ceil(totalItems * MISSING_ITEMS_TOLERANCE_PCT))
  const sortedSets = [...setsPerItem].sort((a, b) => a - b)
  return Math.max(0, sortedSets[allowedMissingItems] ?? 0)
}
