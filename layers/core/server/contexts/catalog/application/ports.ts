import type { Money } from '../../../shared/domain/money'
import type { Quantity } from '../../../shared/domain/quantity'
import type { ItemKind, KitComponent } from '../domain/Product'
import type { Unit } from '../domain/UnitCatalog'
import type { UnitConversion } from '../domain/UnitConversion'

// Ports of the catalog. The route builds them on the request's transaction (uow), so every repository call runs in
// the business and with the user of the request; nothing here takes a tenant id.

export type ProductRecord = {
  id: string
  sku: string | null
  name: string
  baseUnit: string
  brand: string | null
  barcode: string | null
  categoryId: string | null
  categoryName: string | null
  active: boolean
  minStock: Quantity
  itemKind: ItemKind
}

export type ProductWrite = Omit<ProductRecord, 'id'> & { id: string | null; attributes: Record<string, unknown> }

export type SimilarProduct = {
  id: string
  sku: string | null
  name: string
  brand: string | null
  unit: string
  active: boolean
  stockOnHand: Quantity
  /** Average cost with 4 decimals, as stored (Money keeps 2). */
  avgCost: string
  salePrice: Money
}

export interface CatalogRepository {
  units(): Promise<Unit[]>
  findProduct(id: string): Promise<ProductRecord | null>
  findProductBySku(sku: string): Promise<ProductRecord | null>
  skuExists(sku: string): Promise<boolean>
  /** Category with this code, created after the last one (sort order + 10) if missing. */
  ensureCategory(code: string, name: string): Promise<{ id: string; name: string }>
  /** Inserts when `id` is null, updates otherwise; returns the id. */
  saveProduct(product: ProductWrite): Promise<string>
  conversions(productId: string): Promise<UnitConversion[]>
  replaceConversions(productId: string, conversions: readonly UnitConversion[]): Promise<void>
  /** Kind of each product of the business among `ids`; a missing id is not in the business. */
  itemKinds(ids: readonly string[]): Promise<Map<string, ItemKind>>
  kitComponents(kitId: string): Promise<KitComponent[]>
  replaceKitComponents(kitId: string, components: readonly KitComponent[]): Promise<void>
  /** Products whose name equals `name` ignoring case. */
  findByName(name: string): Promise<SimilarProduct[]>
}

// Retail price of a product, owned by pricing (setBasePrice, §3.5 of fase-4-precios).
export interface BasePricePort {
  setRetailPrice(productId: string, price: Money): Promise<void>
}

/**
 * Inventory side of a product (F5-T13, INV7): copies the minimum stock to its balance and, on creation only, enters
 * the initial stock as an adjustment (layer and movement). The catalog never writes stock or cost directly.
 */
export interface ProductStockPort {
  save(productId: string, minStock: Quantity, initial: { qty: Quantity; unitCost: string } | null): Promise<void>
}

/** Writes a catalog event to the outbox in the request's transaction. */
export interface CatalogEvents {
  publish(type: 'ProductCreated' | 'ProductUpdated' | 'ProductConversionsReplaced', payload: Record<string, unknown>): Promise<void>
}

export type CatalogPorts = {
  repo: CatalogRepository
  basePrice: BasePricePort
  stock: ProductStockPort
  events: CatalogEvents
  /** Random suffix for automatic SKUs. */
  skuSuffix: () => string
}

/** A product found by the search, with its live price and stock. */
export type ProductHit = {
  id: string
  sku: string | null
  name: string
  brand: string | null
  unit: string
  salePrice: Money
  stockOnHand: Quantity
}

/**
 * Port `BuscadorProductos` (arquitectura §6.2, §9): products of the business that best fit each text, best first.
 * Retrieval only proposes candidates; whoever uses them decides.
 */
export interface ProductSearch {
  search(texts: readonly string[], limit: number): Promise<ProductHit[][]>
}
