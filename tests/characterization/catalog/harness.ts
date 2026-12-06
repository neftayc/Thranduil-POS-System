import postgres from 'postgres'

import upsertRoute from '../../../layers/core/server/api/products/catalog-upsert.post'
import replaceConversionsRoute from '../../../layers/core/server/api/products/conversions-replace.post'
import conversionsRoute from '../../../layers/core/server/api/products/[id]/conversions.get'
import verifyBrandRoute from '../../../layers/core/server/api/products/verify-brand.post'

import { callRoute, type Route } from '../http'

export { enabled } from '../http'
export type { ApiResult } from '../http'

// F3-T4: the catalog routes, called with a real session of the seed owner of business A (../http.ts).
export const A = '00000000-0000-0000-0000-000000000001'

// Owner connection for assertions and cleanup (no RLS).
export const db = postgres(process.env.DATABASE_ADMIN_URL ?? 'postgresql://postgres:postgres@127.0.0.1:54322/postgres', {
  max: 1,
  prepare: false
})

const routes = {
  upsert: upsertRoute as unknown as Route,
  replaceConversions: replaceConversionsRoute as unknown as Route,
  conversions: conversionsRoute as unknown as Route,
  verifyBrand: verifyBrandRoute as unknown as Route
}

export const api = (route: keyof typeof routes, body?: unknown, params: Record<string, string> = {}) =>
  callRoute(routes[route], body, params)

// Products and categories created by a test file; removed afterwards (the routes commit, there is no rollback).
const createdProducts = new Set<string>()
const createdCategories = new Set<string>()

export const upsert = async (payload: Record<string, unknown>) => {
  const result = await api('upsert', payload)
  if (result.status === 200) createdProducts.add(String(result.body.id))
  return result
}

export const trackCategory = (name: string) => createdCategories.add(name)

export const cleanup = async () => {
  const ids = [...createdProducts]
  // The opening stock (F5-T13) leaves movements and layers.
  await db`delete from public.stock_movements where product_id = any(${ids}::uuid[])`
  await db`delete from public.stock_cost_layers where product_id = any(${ids}::uuid[])`
  await db`delete from public.products where id = any(${ids}::uuid[])`
  await db`delete from public.product_categories where tenant_id = ${A} and name = any(${[...createdCategories]})`
  createdProducts.clear()
  createdCategories.clear()
}

export const product = async (id: string) =>
  (await db`select sku, name, unit, brand, barcode, active, sale_price::text, min_stock::text, stock_on_hand::text,
                   avg_cost::text, product_type, category_id from public.products where id = ${id}`)[0]!
