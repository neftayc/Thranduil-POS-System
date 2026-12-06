import { and, eq, inArray, sql } from 'drizzle-orm'

import { products, productUnitConversions, uomCatalog } from '../../../shared/infrastructure/db/schema'
import type { Tx } from '../../../shared/infrastructure/unitOfWork'
import { UnitCatalog } from '../domain/UnitCatalog'
import { factorFor, type UnitConversion } from '../domain/UnitConversion'

const tenant = sql`public.current_tenant()`
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Units of a product: its base unit, the units it can be sold or bought in, and the factor of a unit text. */
export type ProductUnits = {
  baseUnit: string
  units: string[]
  resolve(text: string | null | undefined): { unit: string; factor: string }
}

// Units of a batch of products with the catalog's own rules (UnitCatalog, factorFor), in three queries. Used by pricing
// and purchasing.
export const makeProductUnits = (tx: Tx) => ({
  async forProducts(productIds: readonly string[]): Promise<Map<string, ProductUnits>> {
    const ids = productIds.filter((id) => UUID.test(id))
    if (!ids.length) return new Map()
    const [units, rows, conversions] = await Promise.all([
      tx.select({ code: uomCatalog.code, label: uomCatalog.label, active: uomCatalog.active }).from(uomCatalog)
        .where(eq(uomCatalog.tenantId, tenant)),
      tx.select({ id: products.id, unit: products.unit }).from(products)
        .where(and(eq(products.tenantId, tenant), inArray(products.id, ids))),
      tx.select({ productId: productUnitConversions.productId, unit: productUnitConversions.unitName,
        factorToBase: productUnitConversions.factorToBase, active: productUnitConversions.isActive })
        .from(productUnitConversions)
        .where(and(eq(productUnitConversions.tenantId, tenant), inArray(productUnitConversions.productId, ids)))
    ])
    const catalog = new UnitCatalog(units)
    return new Map(rows.map((row): [string, ProductUnits] => {
      const baseUnit = catalog.require(row.unit?.trim() || 'unidad')
      const own: UnitConversion[] = conversions.filter((c) => c.productId === row.id).map(({ productId: _p, ...c }) => c)
      return [row.id, {
        baseUnit,
        units: [baseUnit, ...own.filter((c) => c.active && c.unit !== baseUnit).map((c) => c.unit)],
        resolve: (text) => factorFor(text, baseUnit, own, catalog)
      }]
    }))
  }
})
