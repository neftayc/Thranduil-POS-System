import { pricingRow, resolveBatchSchema } from '../../../../../shared/schemas/pricing'
import { makePricingPorts, resolvePrices } from '../../contexts/pricing'
import { defineApiHandler } from '../../shared/http/defineApiHandler'

// The whole cart in one request (F4-T8). Any session of the business; only the owner may price at another moment.
export default defineApiHandler({ permission: 'products.view', body: resolveBatchSchema }, async ({ body, role, tenantId, uow }) => {
  const pricing = await uow.run((tx) =>
    resolvePrices(makePricingPorts(tx, tenantId), {
      lines: body.lines.map((l) => ({ productId: l.product_id, unit: l.unit_name, qty: l.qty_uom })),
      customerId: body.customer_id,
      at: role === 'owner' ? body.sale_at : null
    })
  )
  return { pricing: pricing.map(pricingRow) }
})
