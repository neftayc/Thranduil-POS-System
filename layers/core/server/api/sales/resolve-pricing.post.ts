import { pricingRow, resolvePricingSchema } from '../../../../../shared/schemas/pricing'
import { makePricingPorts, resolvePrices } from '../../contexts/pricing'
import { defineApiHandler } from '../../shared/http/defineApiHandler'

// One line, compatible with the POS (F4-T8): same body and `{ pricing }` response as before, now from the domain.
// sale_at from the client is honoured only for the owner; everyone else is priced now.
export default defineApiHandler({ permission: 'products.view', body: resolvePricingSchema }, async ({ body, role, tenantId, uow }) => {
  const [pricing] = await uow.run((tx) =>
    resolvePrices(makePricingPorts(tx, tenantId), {
      lines: [{ productId: body.product_id, unit: body.unit_name, qty: body.qty_uom }],
      customerId: body.customer_id,
      at: role === 'owner' ? body.sale_at : null
    })
  )
  return { pricing: pricingRow(pricing!) }
})
