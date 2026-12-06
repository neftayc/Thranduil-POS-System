import { and, asc, desc, eq, inArray, max, sql } from 'drizzle-orm'

import { Money } from '../../../shared/domain/money'
import { Quantity } from '../../../shared/domain/quantity'
import {
  inventoryBalances,
  kitComponents,
  productCategories,
  products,
  productUnitConversions,
  uomCatalog
} from '../../../shared/infrastructure/db/schema'
import type { Tx } from '../../../shared/infrastructure/unitOfWork'
import type { CatalogRepository, ProductRecord } from '../application/ports'
import type { ItemKind } from '../domain/Product'

// The business of the transaction (uow sets app.tenant_id). Every query filters by it; RLS is the safety net.
const tenant = sql`public.current_tenant()`

// Ids come from requests: a malformed one is «not found», not a cast error of Postgres.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const isUuid = (id: string) => UUID.test(id)

const record = {
  id: products.id,
  sku: products.sku,
  name: products.name,
  baseUnit: products.unit,
  brand: products.brand,
  barcode: products.barcode,
  categoryId: products.categoryId,
  categoryName: products.productType,
  active: products.active,
  minStock: products.minStock,
  itemKind: products.itemKind
}

const toRecord = (row: Omit<ProductRecord, 'minStock' | 'itemKind'> & { minStock: string; itemKind: string }): ProductRecord => ({
  ...row,
  minStock: Quantity.of(row.minStock),
  itemKind: row.itemKind as ItemKind
})

/** Bound to one transaction: build it inside `uow.run`, never keep it between requests. */
export const makeDrizzleCatalogRepository = (tx: Tx): CatalogRepository => {
  const findOne = async (where: ReturnType<typeof eq>) => {
    const [row] = await tx.select(record).from(products).where(and(eq(products.tenantId, tenant), where)).limit(1)
    return row ? toRecord(row) : null
  }

  return {
    units: () =>
      tx.select({ code: uomCatalog.code, label: uomCatalog.label, active: uomCatalog.active })
        .from(uomCatalog).where(eq(uomCatalog.tenantId, tenant)),

    findProduct: async (id) => (isUuid(id) ? findOne(eq(products.id, id)) : null),

    findProductBySku: (sku) => findOne(eq(products.sku, sku)),

    skuExists: async (sku) => (await findOne(eq(products.sku, sku))) !== null,

    // ensure_product_category: by code; a new one goes after the last (sort order + 10). On a concurrent insert of
    // the same code the existing row wins.
    async ensureCategory(code, name) {
      const find = () =>
        tx.select({ id: productCategories.id, name: productCategories.name }).from(productCategories)
          .where(and(eq(productCategories.tenantId, tenant), eq(productCategories.code, code))).limit(1)
      const [found] = await find()
      if (found) return found
      const [{ last } = { last: null }] = await tx.select({ last: max(productCategories.sortOrder) })
        .from(productCategories).where(eq(productCategories.tenantId, tenant))
      await tx.insert(productCategories).values({ code, name, sortOrder: (last ?? 0) + 10 }).onConflictDoNothing()
      return (await find())[0]!
    },

    async saveProduct({ id, categoryName, baseUnit, minStock, ...product }) {
      const values = {
        ...product,
        unit: baseUnit,
        productType: categoryName,
        minStock: minStock.toNumericString(),
        updatedAt: sql`now()`
      }
      if (!id) return (await tx.insert(products).values(values).returning({ id: products.id }))[0]!.id
      await tx.update(products).set(values).where(and(eq(products.tenantId, tenant), eq(products.id, id)))
      return id
    },

    conversions: async (productId) =>
      !isUuid(productId)
        ? []
        : (
            await tx.select({ unit: productUnitConversions.unitName, factorToBase: productUnitConversions.factorToBase, active: productUnitConversions.isActive })
              .from(productUnitConversions)
              .where(and(eq(productUnitConversions.tenantId, tenant), eq(productUnitConversions.productId, productId)))
              .orderBy(asc(productUnitConversions.unitName))
          ),

    async replaceConversions(productId, conversions) {
      await tx.delete(productUnitConversions)
        .where(and(eq(productUnitConversions.tenantId, tenant), eq(productUnitConversions.productId, productId)))
      if (conversions.length) {
        await tx.insert(productUnitConversions).values(
          conversions.map((c) => ({ productId, unitName: c.unit, factorToBase: c.factorToBase, isActive: c.active }))
        )
      }
    },

    async itemKinds(ids) {
      const valid = ids.filter(isUuid)
      if (!valid.length) return new Map()
      const rows = await tx.select({ id: products.id, kind: products.itemKind }).from(products)
        .where(and(eq(products.tenantId, tenant), inArray(products.id, valid)))
      return new Map(rows.map((r) => [r.id, r.kind as ItemKind]))
    },

    kitComponents: async (kitId) =>
      !isUuid(kitId)
        ? []
        : (
            await tx.select({ productId: kitComponents.componentId, qty: kitComponents.qty }).from(kitComponents)
              .where(and(eq(kitComponents.tenantId, tenant), eq(kitComponents.kitId, kitId)))
              .orderBy(asc(kitComponents.componentId))
          ).map((c) => ({ productId: c.productId, qty: Quantity.of(c.qty) })),

    async replaceKitComponents(kitId, components) {
      await tx.delete(kitComponents).where(and(eq(kitComponents.tenantId, tenant), eq(kitComponents.kitId, kitId)))
      if (components.length) {
        await tx.insert(kitComponents)
          .values(components.map((c) => ({ kitId, componentId: c.productId, qty: c.qty.toNumericString() })))
      }
    },

    // Tables instead of the product_catalog view: stock and cost from the main balance, price from the product's copy.
    async findByName(name) {
      const rows = await tx
        .select({
          id: products.id,
          sku: products.sku,
          name: products.name,
          brand: products.brand,
          unit: products.unit,
          active: products.active,
          stockOnHand: sql<string>`coalesce(${inventoryBalances.stockOnHand}, ${products.stockOnHand})`,
          avgCost: sql<string>`coalesce(${inventoryBalances.avgCost}, ${products.avgCost})`,
          salePrice: products.salePrice
        })
        .from(products)
        // The balance of the main location (F5-T11: a product can have one per location).
        .leftJoin(inventoryBalances, and(eq(inventoryBalances.productId, products.id),
          eq(inventoryBalances.locationId, sql`public.default_location_id(${products.tenantId})`)))
        .where(and(eq(products.tenantId, tenant), sql`lower(${products.name}) = lower(${name})`))
        .orderBy(desc(products.active))
        .limit(100)
      return rows.map((r) => ({
        ...r,
        stockOnHand: Quantity.of(r.stockOnHand),
        salePrice: Money.fromNumeric(r.salePrice)
      }))
    }
  }
}
