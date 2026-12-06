import { and, asc, eq, gt, inArray, sql } from 'drizzle-orm'

import { NotFoundError } from '../../../shared/domain/errors'
import { Quantity } from '../../../shared/domain/quantity'
import { inventoryBalances, locations, products, stockCostLayers, stockMovements } from '../../../shared/infrastructure/db/schema'
import type { Tx } from '../../../shared/infrastructure/unitOfWork'
import type { InventoryRepository, LockedBalance } from '../application/ports'
import type { ItemKind } from '../domain/model'

const tenant = sql`public.current_tenant()`
const user = sql`nullif(current_setting('app.user_id', true), '')::uuid`

// Inventory over Drizzle, inside the request's transaction (fase-5 §4). Rows of other businesses are filtered here and
// by RLS; tenant_id comes from its column default.
export const makeDrizzleInventoryRepository = (tx: Tx): InventoryRepository => ({
  async defaultLocation() {
    const [row] = await tx.execute<{ id: string }>(sql`select public.default_location_id(${tenant}) as id`)
    return row!.id
  },

  async activeLocation(id) {
    const rows = await tx.select({ id: locations.id }).from(locations)
      .where(and(eq(locations.tenantId, tenant), eq(locations.id, id), eq(locations.active, true)))
    return rows.length > 0
  },

  async lockBalances(productIds, locationId) {
    const ids = [...new Set(productIds)].sort()
    const found = await tx.select({ id: products.id, minStock: products.minStock }).from(products)
      .where(and(eq(products.tenantId, tenant), inArray(products.id, ids))).orderBy(asc(products.id))
    if (found.length !== ids.length) throw new NotFoundError('Producto no encontrado')
    await tx.insert(inventoryBalances)
      .values(found.map((p) => ({ productId: p.id, locationId, minStock: p.minStock })))
      .onConflictDoNothing()
    const rows = await tx.select({
      productId: inventoryBalances.productId, onHand: inventoryBalances.stockOnHand, avgCost: inventoryBalances.avgCost,
      minStock: inventoryBalances.minStock, name: products.name, kind: products.itemKind
    }).from(inventoryBalances).innerJoin(products, eq(products.id, inventoryBalances.productId))
      .where(and(eq(inventoryBalances.tenantId, tenant), eq(inventoryBalances.locationId, locationId), inArray(inventoryBalances.productId, ids)))
      .orderBy(asc(inventoryBalances.productId))
      .for('update', { of: inventoryBalances })
    return new Map(rows.map((r): [string, LockedBalance] => [r.productId, {
      productId: r.productId, name: r.name, kind: r.kind as ItemKind, avgCost: r.avgCost,
      onHand: Quantity.of(r.onHand, { allowNegative: true }), minStock: Quantity.of(r.minStock)
    }]))
  },

  async lockLayers(productId, locationId) {
    const rows = await tx.select({
      id: stockCostLayers.id, layerDate: stockCostLayers.layerDate, fifoOrder: stockCostLayers.fifoOrder,
      qtyRemaining: stockCostLayers.qtyRemaining, unitCost: stockCostLayers.costUnit
    }).from(stockCostLayers)
      .where(and(eq(stockCostLayers.tenantId, tenant), eq(stockCostLayers.productId, productId),
        eq(stockCostLayers.locationId, locationId), gt(stockCostLayers.qtyRemaining, '0')))
      .orderBy(asc(stockCostLayers.layerDate), asc(stockCostLayers.fifoOrder))
      .for('update')
    return rows.map((r) => ({ ...r, layerDate: new Date(r.layerDate), qtyRemaining: Quantity.of(r.qtyRemaining) }))
  },

  async lockPurchaseLayer(purchaseItemId) {
    const [row] = await tx.select({
      id: stockCostLayers.id, locationId: stockCostLayers.locationId, layerDate: stockCostLayers.layerDate,
      qtyIn: stockCostLayers.qtyIn, qtyRemaining: stockCostLayers.qtyRemaining, unitCost: stockCostLayers.costUnit
    }).from(stockCostLayers)
      .where(and(eq(stockCostLayers.tenantId, tenant), eq(stockCostLayers.purchaseItemId, purchaseItemId), gt(stockCostLayers.qtyRemaining, '0')))
      .for('update')
    return row
      ? { ...row, layerDate: new Date(row.layerDate), qtyIn: Quantity.of(row.qtyIn), qtyRemaining: Quantity.of(row.qtyRemaining) }
      : null
  },

  async appendMovement(m) {
    const [row] = await tx.insert(stockMovements).values({
      productId: m.productId, locationId: m.locationId, movementType: m.type, qty: m.qty.toNumericString(),
      costUnit: m.unitCost, refTable: m.refTable, refId: m.refId, createdBy: user
    }).returning({ id: stockMovements.id })
    return row!.id
  },

  async appendLayer(l) {
    const [row] = await tx.insert(stockCostLayers).values({
      productId: l.productId, locationId: l.locationId, source: l.source, qtyIn: l.qty.toNumericString(),
      qtyRemaining: l.qty.toNumericString(), costUnit: l.unitCost, purchaseId: l.purchaseId, purchaseItemId: l.purchaseItemId,
      createdBy: user, ...(l.layerDate && { layerDate: l.layerDate.toISOString() })
    }).returning({ id: stockCostLayers.id })
    return row!.id
  },

  async updateLayerRemaining(layerId, remaining) {
    await tx.update(stockCostLayers).set({ qtyRemaining: remaining.toNumericString(), updatedAt: sql`now()` })
      .where(and(eq(stockCostLayers.tenantId, tenant), eq(stockCostLayers.id, layerId)))
  },

  async saveBalance(productId, locationId, { onHand, avgCost }) {
    await tx.update(inventoryBalances).set({ stockOnHand: onHand.toNumericString(), avgCost, updatedAt: sql`now()` })
      .where(and(eq(inventoryBalances.tenantId, tenant), eq(inventoryBalances.productId, productId), eq(inventoryBalances.locationId, locationId)))
    // products.stock_on_hand/avg_cost stay a copy of the main location until Phase 6 drops them (§5.2).
    await tx.update(products).set({ stockOnHand: onHand.toNumericString(), avgCost })
      .where(and(eq(products.tenantId, tenant), eq(products.id, productId), sql`${locationId}::uuid = public.default_location_id(${tenant})`))
  },

  async saveMinStock(productId, locationId, minStock) {
    await tx.update(inventoryBalances).set({ minStock: minStock.toNumericString(), updatedAt: sql`now()` })
      .where(and(eq(inventoryBalances.tenantId, tenant), eq(inventoryBalances.productId, productId), eq(inventoryBalances.locationId, locationId)))
  }
})
