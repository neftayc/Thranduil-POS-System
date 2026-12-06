import applyRoute from '../../../layers/core/server/api/inventory/apply.post'
import closeRoute from '../../../layers/core/server/api/inventory/close.post'
import inventoryPageRoute from '../../../layers/core/server/api/inventory/page.get'
import startRoute from '../../../layers/core/server/api/inventory/start.post'
import correctPurchaseRoute from '../../../layers/core/server/api/purchases/items.patch'
import createPurchaseRoute from '../../../layers/core/server/api/purchases/create.post'
import purchasesPageRoute from '../../../layers/core/server/api/purchases/page.get'

import { callRoute, type Route } from '../http'
import { A, db } from './harness'

// F5-T1: the legacy purchase-correction and count routes commit (no transaction to roll back): the product of a test file
// and everything written for it are removed afterwards.
const routes = {
  createPurchase: createPurchaseRoute,
  correctPurchase: correctPurchaseRoute,
  start: startRoute,
  apply: applyRoute,
  close: closeRoute,
  inventoryPage: inventoryPageRoute,
  purchasesPage: purchasesPageRoute
} as unknown as Record<string, Route>

export const api = (route: keyof typeof routes, body?: unknown, as?: string) => callRoute(routes[route]!, body, {}, { as })

export const SEED_SESSION = '1c000001-0000-4000-8000-000000000001'

export const createProduct = async () => {
  const [p] = await db`insert into public.products (tenant_id, sku, name, unit)
                       values (${A}, ${'CHAR-RT-' + crypto.randomUUID().slice(0, 8)}, 'Caracterización rutas', 'unidad') returning id`
  await db`insert into public.product_unit_conversions (tenant_id, product_id, unit_name, factor_to_base) values (${A}, ${p!.id}, 'caja', 12)`
  return String(p!.id)
}

export const removeProduct = async (id: string) => {
  await db`delete from public.inventory_count_items where product_id = ${id}`
  await db`delete from public.stock_movements where product_id = ${id}`
  await db`delete from public.stock_cost_layers where product_id = ${id}`
  await db`delete from public.purchase_item_corrections where purchase_item_id in (select id from public.purchase_items where product_id = ${id})`
  const purchases = await db`delete from public.purchase_items where product_id = ${id} returning purchase_id`
  await db`delete from public.purchases where id = any(${purchases.map((p) => p.purchase_id)}::uuid[])`
  await db`delete from public.inventory_balances where product_id = ${id}`
  await db`delete from public.products where id = ${id}`
}

/** Registers a purchase through POST /api/purchases/create (registerPurchase since F5-T7) and returns its id. */
export const buyThroughRoute = async (items: unknown[]) => {
  const r = await api('createPurchase', { invoice_no: 'CHAR-F1', items })
  if (r.status !== 200) throw new Error(JSON.stringify(r))
  return String(r.body.id)
}
