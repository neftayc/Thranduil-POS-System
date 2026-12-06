import { makePricingPorts, resolvePrices } from '../../layers/core/server/contexts/pricing'
import type { ApiHandlerContext } from '../../layers/core/server/shared/http/defineApiHandler'

type SchoolItem = { qty?: number | string | null; brands?: { product?: { id: string; sale_price?: unknown } | null }[] | null }

// F4-T9: school lists are valued at the price the POS would charge (§3.5): pricing.resolvePrices for each brand's
// product, in its base unit, for the quantity the item needs, with the business's default customer group, now.
// It replaces products.sale_price in the loaded items, so the valuation code stays as it was.
export const priceSchoolItems = async ({ uow, tenantId }: Pick<ApiHandlerContext<unknown, unknown>, 'uow' | 'tenantId'>, items: readonly unknown[]) => {
  // Loaded with the untyped admin client: a brand's product is one row (products is to-one).
  const targets = (items as SchoolItem[]).flatMap((item) =>
    (item.brands ?? []).flatMap((brand) => (brand.product ? [{ product: brand.product, qty: String(item.qty || 1) }] : [])))
  if (!targets.length) return
  const prices = await uow.run((tx) =>
    resolvePrices(makePricingPorts(tx, tenantId), { lines: targets.map((t) => ({ productId: t.product.id, qty: t.qty })) }))
  targets.forEach((t, i) => { t.product.sale_price = Number(prices[i]!.priceUom) })
}
