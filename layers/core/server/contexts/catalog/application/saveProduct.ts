import { NotFoundError } from '../../../shared/domain/errors'
import { Money, type MoneyInput } from '../../../shared/domain/money'
import { parseBig, Quantity, type QuantityInput } from '../../../shared/domain/quantity'
import { categoryCode } from '../domain/Category'
import { kitComposition, productData, type ProductInput } from '../domain/Product'
import { generateSku } from '../domain/Sku'
import { UnitCatalog } from '../domain/UnitCatalog'
import type { CatalogPorts, CatalogRepository, ProductWrite } from './ports'

export type SaveProductInput = ProductInput & {
  salePrice?: MoneyInput | null
  stockOnHand?: QuantityInput | null
  avgCost?: string | number | null
  /** Kit composition; omitted keeps the current one unless the kind changes (then it is cleared). */
  components?: { productId: string; qty: QuantityInput }[] | null
}

const SKU_ATTEMPTS = 5
const AVG_COST_SCALE = 4
const EVENT_FIELDS = ['sku', 'name', 'baseUnit', 'brand', 'barcode', 'categoryName', 'active', 'itemKind'] as const

const optional = <T, R>(value: T | null | undefined, map: (value: T) => R) =>
  value === null || value === undefined ? null : map(value)

export const requireProduct = async (repo: CatalogRepository, id: string) => {
  const product = await repo.findProduct(id)
  if (!product) throw new NotFoundError('Producto no encontrado')
  return product
}

const newSku = async ({ repo, skuSuffix }: CatalogPorts, name: string) => {
  for (let i = 0; i < SKU_ATTEMPTS; i++) {
    const sku = generateSku(name, skuSuffix())
    if (!(await repo.skuExists(sku))) return sku
  }
  throw new Error('No se pudo generar un SKU único')
}

// GuardarProducto (upsert_product_catalog): creates or edits a product of the business. Without id, an existing SKU
// edits that product (C4). An empty SKU is generated on creation and kept on edit; no category keeps the previous one
// (C8). The retail price goes to pricing; the stock/cost override through a temporary legacy port.
export const saveProduct = async (ports: CatalogPorts, input: SaveProductInput) => {
  const { repo } = ports
  const data = productData(input, new UnitCatalog(await repo.units()))

  const existing = data.id ? await requireProduct(repo, data.id) : data.sku ? await repo.findProductBySku(data.sku) : null

  const category = data.categoryName ? await repo.ensureCategory(categoryCode(data.categoryName), data.categoryName) : null
  const itemKind = input.itemKind ? data.itemKind : (existing?.itemKind ?? data.itemKind)

  const write: ProductWrite = {
    ...data,
    id: existing?.id ?? null,
    sku: data.sku ?? existing?.sku ?? (await newSku(ports, data.name)),
    categoryId: category?.id ?? existing?.categoryId ?? null,
    categoryName: category?.name ?? existing?.categoryName ?? null,
    itemKind
  }

  // A new product or a change of kind starts from an empty composition, so a kit cannot be left without components.
  const requested = input.components ?? (existing?.itemKind === itemKind ? null : [])
  const kinds = requested && (await repo.itemKinds(requested.map((c) => c.productId)))
  const components =
    requested && kitComposition(write.id, itemKind, requested.map((c) => ({ ...c, kind: kinds?.get(c.productId) ?? null })))

  const id = await repo.saveProduct(write)
  if (components) await repo.replaceKitComponents(id, components)
  await ports.basePrice.setRetailPrice(id, Money.of(input.salePrice ?? 0).round())
  await ports.stock.apply(id, {
    minStock: data.minStock,
    stockOnHand: optional(input.stockOnHand, Quantity.of),
    avgCost: optional(input.avgCost, (v) => parseBig(v).toFixed(AVG_COST_SCALE))
  })

  const saved = { ...write, id }
  await ports.events.publish(existing ? 'ProductUpdated' : 'ProductCreated', {
    productId: id,
    ...(existing
      ? { changed: EVENT_FIELDS.filter((f) => existing[f] !== saved[f]) }
      : Object.fromEntries(EVENT_FIELDS.map((f) => [f, saved[f]])))
  })
  return { id }
}
