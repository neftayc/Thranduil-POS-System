import { ruleKind } from '../../../../../../shared/schemas/pricing'
import { deleteRule, makePricingPorts } from '../../../contexts/pricing'
import { defineApiHandler } from '../../../shared/http/defineApiHandler'

export default defineApiHandler({ permission: 'pricing.edit' }, async ({ event, tenantId, uow }) => {
  const kind = ruleKind(event.context.params?.kind)
  await uow.run((tx) => deleteRule(makePricingPorts(tx, tenantId), kind, String(event.context.params?.id ?? '')))
  return { ok: true as const }
})
