import { buildConversions, factorFor } from '../domain/UnitConversion'
import { UnitCatalog } from '../domain/UnitCatalog'
import type { CatalogPorts } from './ports'
import { requireProduct } from './saveProduct'

// ReemplazarConversiones (replace_product_unit_conversions): the given list replaces every presentation.
export const replaceConversions = async ({ repo, events }: CatalogPorts, productId: string, items: unknown) => {
  const product = await requireProduct(repo, productId)
  const conversions = buildConversions(items, product.baseUnit, new UnitCatalog(await repo.units()))
  await repo.replaceConversions(productId, conversions)
  await events.publish('ProductConversionsReplaced', { productId, units: conversions.map((c) => c.unit) })
  return conversions
}

// ConvertirUnidad (resolve_product_uom_factor): unit and base units per unit of `unitText` for a product.
export const convertUnit = async ({ repo }: Pick<CatalogPorts, 'repo'>, productId: string, unitText: string | null) => {
  const product = await requireProduct(repo, productId)
  const [units, conversions] = await Promise.all([repo.units(), repo.conversions(productId)])
  return factorFor(unitText, product.baseUnit, conversions, new UnitCatalog(units))
}
