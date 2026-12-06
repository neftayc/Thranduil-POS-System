import type { PriceRule, RuleKind } from '../domain/rules'

// Ports of pricing. The route builds them on the request's transaction (uow): every call runs in the business and
// with the user of the request; nothing here takes a tenant id.

/** Units of one product: its base unit, the units it sells in and R1 (catalog.factorFor). */
export type ProductUnits = {
  baseUnit: string
  /** Base unit plus the active presentations, as canonical codes. */
  units: string[]
  /** Canonical unit and factor of a text; empty means the base unit. Throws if unknown or not configured. */
  resolve(text: string | null | undefined): { unit: string; factor: string }
}

export interface UnitsPort {
  /** One entry per product of the business among `ids`; a missing id is not in the business. */
  forProducts(ids: readonly string[]): Promise<Map<string, ProductUnits>>
}

/** R3: current retail price, else products.sale_price, else null; currency of that price or PEN. */
export type BasePrice = { amount: string | null; currency: string }

/** A rule to create (id null) or edit; createdAt is set by the database. */
export type RuleWrite = (PriceRule extends infer R ? (R extends PriceRule ? Omit<R, 'id' | 'createdAt'> : never) : never) & { id: string | null }

/** Lists for the pricing screen: products with their base price (R3), active units and active customer groups. */
export type PricingCatalogs = {
  products: { id: string; sku: string | null; name: string; unit: string; salePrice: string }[]
  units: { code: string; label: string }[]
  customerGroups: { code: string; label: string }[]
}

export interface PricingRepository {
  catalogs(): Promise<PricingCatalogs>
  basePrices(productIds: readonly string[]): Promise<Map<string, BasePrice>>
  /** Rules of these products. With `at`, only the active ones in force then (filtered in SQL). */
  rules(productIds: readonly string[], at: Date | null): Promise<PriceRule[]>
  findRule(kind: RuleKind, id: string): Promise<PriceRule | null>
  /** Inserts when `id` is null, updates otherwise; returns the id. */
  saveRule(rule: RuleWrite): Promise<string>
  deleteRule(kind: RuleKind, id: string): Promise<boolean>
  /** Group of a customer of the business; null when there is none. */
  customerGroupOf(customerId: string): Promise<string | null>
  activeGroups(): Promise<string[]>
  defaultCustomerGroup(): Promise<string>
  /** Current retail price (2 decimals) in PEN. */
  currentRetailPrice(productId: string): Promise<{ id: string; amount: string } | null>
  /** Closes `previousId` (if any) and opens a new current retail price. */
  replaceRetailPrice(productId: string, amount: string, previousId: string | null): Promise<void>
  /** TEMPORAL: products.sale_price is a derived copy until Phase 7 (§3.5). */
  copySalePrice(productId: string, amount: string): Promise<void>
}

export type PricingEventType = 'BasePriceChanged' | 'PriceRuleChanged'

/** Writes a pricing event to the outbox in the request's transaction. */
export interface PricingEvents {
  publish(type: PricingEventType, payload: Record<string, unknown>): Promise<void>
}

export type PricingPorts = {
  repo: PricingRepository
  units: UnitsPort
  events: PricingEvents
  now: () => Date
}
