import { ruleBodySchema, ruleKind, ruleWrite } from '../../../../../shared/schemas/pricing'
import { makePricingPorts, saveRule, type RuleWrite } from '../../contexts/pricing'
import { defineApiHandler } from '../../shared/http/defineApiHandler'

// Creates a rule (presentation, wholesale, promotion, customer-group-price) with V1–V6 (F4-T8).
export default defineApiHandler({ permission: 'pricing.edit', body: ruleBodySchema }, async ({ event, body, tenantId, uow }) => {
  const rule = { ...ruleWrite(ruleKind(event.context.params?.kind), body, true), id: null } as RuleWrite
  const { id } = await uow.run((tx) => saveRule(makePricingPorts(tx, tenantId), rule))
  return { ok: true as const, id }
})
