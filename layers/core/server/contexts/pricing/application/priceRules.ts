import { NotFoundError } from '../../../shared/domain/errors'
import { validateRule, type PriceRule, type RuleKind } from '../domain/rules'
import type { PricingPorts, RuleWrite } from './ports'

const ruleNotFound = () => new NotFoundError('Regla no encontrada')

// Products, units and customer groups for the pricing screen.
export const getCatalogs = ({ repo }: PricingPorts) => repo.catalogs()

// Rules of a product, all of them (inactive and out of date included), for the pricing screen.
export const getRules = ({ repo }: PricingPorts, productId: string) => repo.rules([productId], null)

// Creates (id null) or edits a rule after V1–V6. The unit is stored as its canonical code; an edit keeps the product.
export const saveRule = async ({ repo, units, events }: PricingPorts, input: RuleWrite) => {
  const existing = input.id ? await repo.findRule(input.kind, input.id) : null
  if (input.id && !existing) throw ruleNotFound()
  const productId = existing?.productId ?? input.productId
  const product = (await units.forProducts([productId])).get(productId)
  if (!product) throw new NotFoundError('Producto no encontrado')

  const rule = { ...input, productId } as RuleWrite
  if ('unit' in rule && rule.unit !== null) rule.unit = product.resolve(rule.unit).unit
  const [others, activeGroups] = await Promise.all([repo.rules([productId], null), repo.activeGroups()])
  validateRule({ ...rule, id: rule.id ?? '', createdAt: new Date() } as PriceRule, { units: product.units, activeGroups }, others)

  const id = await repo.saveRule(rule)
  await events.publish('PriceRuleChanged', { kind: rule.kind, productId, ruleId: id, action: existing ? 'updated' : 'created' })
  return { id }
}

// Edits only the fields given (undefined keeps the current value), then saves like saveRule. The product never changes.
export const updateRule = async (ports: PricingPorts, kind: RuleKind, id: string, changes: Partial<RuleWrite>) => {
  const existing = await ports.repo.findRule(kind, id)
  if (!existing) throw ruleNotFound()
  const given = Object.fromEntries(Object.entries(changes).filter(([, value]) => value !== undefined))
  const { createdAt: _createdAt, ...current } = existing
  return saveRule(ports, { ...current, ...given, id, kind, productId: existing.productId } as RuleWrite)
}

export const deleteRule = async ({ repo, events }: PricingPorts, kind: RuleKind, id: string) => {
  const rule = await repo.findRule(kind, id)
  if (!rule || !(await repo.deleteRule(kind, id))) throw ruleNotFound()
  await events.publish('PriceRuleChanged', { kind, productId: rule.productId, ruleId: id, action: 'deleted' })
}
