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
  const price = (lines: typeof targets) => uow.run((tx) =>
    resolvePrices(makePricingPorts(tx, tenantId), { lines: lines.map((t) => ({ productId: t.product.id, qty: t.qty })) }))
  // One batch; if a product cannot be priced (e.g. its base unit is inactive), each one alone, and the failing ones
  // keep sale_price, so one bad product does not break the whole report.
  const prices = await price(targets).catch(() => Promise.all(targets.map((t) => price([t]).then(([r]) => r, () => null))))
  targets.forEach((t, i) => { const r = prices[i]; if (r) t.product.sale_price = Number(r.priceUom) })
}
