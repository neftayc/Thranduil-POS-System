import { ruleBodySchema, ruleKind, ruleWrite } from '../../../../../../shared/schemas/pricing'
import { makePricingPorts, updateRule } from '../../../contexts/pricing'
import { defineApiHandler } from '../../../shared/http/defineApiHandler'

// Edits the fields sent; the others keep their value and the product never changes (F4-T8).
export default defineApiHandler({ permission: 'pricing.edit', body: ruleBodySchema }, async ({ event, body, tenantId, uow }) => {
  const kind = ruleKind(event.context.params?.kind)
  const { product_id: _ignored, ...changes } = body
  const id = String(event.context.params?.id ?? '')
  await uow.run((tx) => updateRule(makePricingPorts(tx, tenantId), kind, id, ruleWrite(kind, changes, false)))
  return { ok: true as const, id }
})
