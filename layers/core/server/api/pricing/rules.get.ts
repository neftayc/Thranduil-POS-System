import { z } from 'zod'

import { ruleRow } from '../../../../../shared/schemas/pricing'
import { getRules, makePricingPorts, ofKind } from '../../contexts/pricing'
import { defineApiHandler } from '../../shared/http/defineApiHandler'

// Rules of a product, grouped by kind as the pricing screen reads them (F4-T8).
export default defineApiHandler(
  { permission: 'pricing.edit', query: z.object({ product_id: z.string().trim().min(1, 'Producto inválido') }) },
  async ({ query, tenantId, uow }) => {
    const rules = await uow.run((tx) => getRules(makePricingPorts(tx, tenantId), query.product_id))
    return {
      presentationRules: ofKind(rules, 'presentation').map(ruleRow),
      wholesaleTiers: ofKind(rules, 'wholesale').map(ruleRow),
      promotions: ofKind(rules, 'promotion').map(ruleRow),
      customerGroupPrices: ofKind(rules, 'customer_group').map(ruleRow)
    }
  }
)
