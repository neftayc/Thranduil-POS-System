import { getCatalogs, makePricingPorts } from '../../contexts/pricing'
import { defineApiHandler } from '../../shared/http/defineApiHandler'

// Lists for the pricing screen (F4-T8).
export default defineApiHandler({ permission: 'pricing.edit' }, async ({ tenantId, uow }) => {
  const { products, units, customerGroups } = await uow.run((tx) => getCatalogs(makePricingPorts(tx, tenantId)))
  return { products: products.map(({ salePrice, ...p }) => ({ ...p, sale_price: salePrice })), units, customerGroups }
})
