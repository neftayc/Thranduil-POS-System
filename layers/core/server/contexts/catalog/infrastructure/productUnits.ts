import { and, eq, inArray, sql } from 'drizzle-orm'

import { UnitCatalog, factorFor, type UnitConversion } from '../../catalog'
import { products, productUnitConversions, uomCatalog } from '../../../shared/infrastructure/db/schema'
import type { Tx } from '../../../shared/infrastructure/unitOfWork'
import type { ProductUnits, UnitsPort } from '../application/ports'
import { uuids } from './drizzlePricingRepository'

const tenant = sql`public.current_tenant()`

// R1 with the catalog's own rules (UnitCatalog, factorFor), reading units and presentations of the whole batch in
// three queries. Reads only: the catalog owns these tables.
export const makeProductUnits = (tx: Tx): UnitsPort => ({
  async forProducts(productIds) {
    const ids = uuids(productIds)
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
