import { getConversions, makeCatalogPorts } from '../../../contexts/catalog'
import { defineApiHandler } from '../../../shared/http/defineApiHandler'

// Presentations of a product (F3-T8). The factor is a numeric string with 6 decimals (D38).
export default defineApiHandler({ permission: 'products.view' }, async ({ event, tenantId, uow }) => {
  const id = String(event.context.params?.id ?? '').trim()
  const conversions = await uow.run((tx) => getConversions(makeCatalogPorts(tx, tenantId), id))
  return { items: conversions.map((c) => ({ unit_name: c.unit, factor_to_base: c.factorToBase, is_active: c.active })) }
})
