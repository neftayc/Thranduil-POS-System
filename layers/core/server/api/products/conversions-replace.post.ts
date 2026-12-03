import { conversionsReplaceSchema } from '../../../../../shared/schemas/catalog'
import { makeCatalogPorts, replaceConversions } from '../../contexts/catalog'
import { defineApiHandler } from '../../shared/http/defineApiHandler'

// ReemplazarConversiones (F3-T8): replaces replace_product_unit_conversions.
export default defineApiHandler({ permission: 'products.edit', body: conversionsReplaceSchema }, async ({ body, tenantId, uow }) => {
  await uow.run((tx) => replaceConversions(makeCatalogPorts(tx, tenantId), body.p_product_id, body.p_items))
  return { ok: true as const }
})
