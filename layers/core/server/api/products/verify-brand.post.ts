import { verifyBrandSchema } from '../../../../../shared/schemas/catalog'
import { findSimilarProducts, makeCatalogPorts } from '../../contexts/catalog'
import { defineApiHandler } from '../../shared/http/defineApiHandler'

// BuscarSimilares (F3-T8): does a product with this name and brand exist? Amounts are numeric strings (D38).
export default defineApiHandler({ permission: 'products.view', body: verifyBrandSchema }, async ({ body, tenantId, uow }) => {
  const res = await uow.run((tx) =>
    findSimilarProducts(makeCatalogPorts(tx, tenantId), { name: body.name, brand: body.brand, excludeId: body.exclude_product_id })
  )
  const m = res.match
  return {
    exists: res.exists,
    requested: res.requested,
    match: m && {
      id: m.id,
      sku: m.sku,
      name: m.name,
      brand: m.brand,
      unit: m.unit,
      stock_on_hand: m.stockOnHand.toNumericString(),
      avg_cost: m.avgCost,
      sale_price: m.salePrice.toNumericString(),
      active: m.active
    },
    matches_count: res.matchesCount
  }
})
