import { NotFoundError } from '../../../shared/domain/errors'
import { resolveCustomerGroup } from '../domain/customerGroup'
import { resolvePrice, type PriceResolution } from '../domain/resolvePrice'
import type { PriceRule } from '../domain/rules'
import type { PricingPorts } from './ports'

export type PriceLine = { productId: string; unit?: string | null; qty?: string | null }

const productNotFound = () => new NotFoundError('Producto no encontrado')

// ResolverPrecio for a cart (resolve_sale_item_pricing per line): one query per rule type for all the products, then
// the pure function per line. Results keep the order of `lines`.
export const resolvePrices = async (
  { repo, units, now }: PricingPorts,
  input: { lines: readonly PriceLine[]; customerId?: string | null; at?: Date | null }
): Promise<PriceResolution[]> => {
  const at = input.at ?? now()
  const ids = [...new Set(input.lines.map((l) => l.productId))]
  const [productUnits, basePrices, rules, activeGroups, defaultGroup, customerGroup] = await Promise.all([
    units.forProducts(ids),
    repo.basePrices(ids),
    repo.rules(ids, at),
    repo.activeGroups(),
    repo.defaultCustomerGroup(),
    input.customerId ? repo.customerGroupOf(input.customerId) : null
  ])
  const group = resolveCustomerGroup(customerGroup, activeGroups, defaultGroup)
  const byProduct = Map.groupBy(rules, (r: PriceRule) => r.productId)

  return input.lines.map((line) => {
    const product = productUnits.get(line.productId)
    const base = basePrices.get(line.productId)
    if (!product || !base) throw productNotFound()
    const { unit, factor } = product.resolve(line.unit)
    return resolvePrice({
      unit, factor, baseUnit: product.baseUnit, qtyUom: line.qty ?? null, basePrice: base.amount, currency: base.currency,
      customerGroup: group, rules: byProduct.get(line.productId) ?? [], at
    })
  })
}

// One option per unit the product sells in (base first), each with its resolved price for one unit of it.
export const listPriceOptions = async (ports: PricingPorts, input: { productId: string; customerId?: string | null }) => {
  const product = (await ports.units.forProducts([input.productId])).get(input.productId)
  if (!product) throw productNotFound()
  return resolvePrices(ports, {
    lines: product.units.map((unit) => ({ productId: input.productId, unit })),
    customerId: input.customerId
  })
}
