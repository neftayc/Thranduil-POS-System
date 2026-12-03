import { Quantity, type QuantityInput } from '../../../shared/domain/quantity'
import { invalidAttributes, invalidKit, nameRequired } from './errors'
import { normalizeSku } from './Sku'
import type { UnitCatalog } from './UnitCatalog'

export type ItemKind = 'stock_item' | 'service' | 'kit'

export type ProductInput = {
  id?: string | null
  sku?: string | null
  name?: string | null
  unit?: string | null
  brand?: string | null
  barcode?: string | null
  categoryName?: string | null
  active?: boolean | null
  minStock?: QuantityInput | null
  itemKind?: ItemKind | null
  attributes?: Record<string, unknown> | null
}

export type ProductData = {
  id: string | null
  sku: string | null
  name: string
  baseUnit: string
  brand: string | null
  barcode: string | null
  categoryName: string | null
  active: boolean
  minStock: Quantity
  itemKind: ItemKind
  attributes: Record<string, unknown>
}

const blankToNull = (value: string | null | undefined) => value?.trim() || null

// Validated product data (invariants 1, 3 and 6 of §3.2) with the defaults of upsert_product_catalog: unit «unidad»,
// active, minimum stock 0. No business has modules yet, so attributes must be empty (§8.2).
export const productData = (input: ProductInput, units: UnitCatalog): ProductData => {
  const name = input.name?.trim()
  if (!name) throw nameRequired()
  const attributes = input.attributes ?? {}
  if (Object.keys(attributes).length) throw invalidAttributes()
  return {
    id: input.id || null,
    sku: normalizeSku(input.sku),
    name,
    baseUnit: units.require(blankToNull(input.unit) ?? 'unidad'),
    brand: blankToNull(input.brand),
    barcode: blankToNull(input.barcode),
    categoryName: blankToNull(input.categoryName),
    active: input.active ?? true,
    minStock: Quantity.of(input.minStock ?? 0),
    itemKind: input.itemKind ?? 'stock_item',
    attributes
  }
}

const positive = (value: QuantityInput): Quantity | null => {
  try {
    const qty = Quantity.of(value)
    return qty.isZero() ? null : qty
  } catch {
    return null
  }
}

export type KitComponent = { productId: string; qty: Quantity }
export type ComponentCandidate = { productId: string; qty: QuantityInput; kind: ItemKind | null }

// Composition of a kit (D50): only a kit has one, it is not empty, and each component is a stock item of the same
// business (kind null = not found there), different from the kit, listed once, with a positive base quantity.
export const kitComposition = (kitId: string | null, kind: ItemKind, components: readonly ComponentCandidate[]) => {
  if (kind !== 'kit') {
    if (components.length) throw invalidKit('solo un kit tiene componentes')
    return []
  }
  if (!components.length) throw invalidKit('necesita al menos un componente')
  const seen = new Set<string>()
  return components.map((c): KitComponent => {
    if (c.productId === kitId) throw invalidKit('no puede contenerse a sí mismo')
    if (c.kind !== 'stock_item') throw invalidKit('los componentes deben ser productos con stock del negocio')
    if (seen.has(c.productId)) throw invalidKit('componente repetido')
    seen.add(c.productId)
    const qty = positive(c.qty)
    if (!qty) throw invalidKit('la cantidad debe ser mayor que cero')
    return { productId: c.productId, qty }
  })
}
