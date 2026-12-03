import postgres from 'postgres'

import upsertRoute from '../../../layers/core/server/api/products/catalog-upsert.post'
import replaceConversionsRoute from '../../../layers/core/server/api/products/conversions-replace.post'
import conversionsRoute from '../../../layers/core/server/api/products/[id]/conversions.get'
import verifyBrandRoute from '../../../layers/core/server/api/products/verify-brand.post'

// F3-T4: the catalog routes with a real session of the seed owner of business A. Tests stub h3 (tests/stubs/h3.mjs):
// a route is a function over a fake event, as in tests/writeRoutes.test.mjs. Since F3-T8 the imports point to the
// routes of the catalog context; only the approved behaviour changes were edited in the tests.
export const enabled = Boolean(process.env.DATABASE_URL && process.env.SUPABASE_URL && process.env.SUPABASE_ANON_KEY)
export const A = '00000000-0000-0000-0000-000000000001'

// Owner connection for assertions and cleanup (no RLS).
export const db = postgres(process.env.DATABASE_ADMIN_URL ?? 'postgresql://postgres:postgres@127.0.0.1:54322/postgres', {
  max: 1,
  prepare: false
})

// Routes take an H3Event; the stubbed h3 only needs the fields of the fake event built in `api`.
type Route = typeof upsertRoute
const routes = {
  upsert: upsertRoute,
  replaceConversions: replaceConversionsRoute as unknown as Route,
  conversions: conversionsRoute as unknown as Route,
  verifyBrand: verifyBrandRoute as unknown as Route
}

let token: Promise<string> | undefined
const signIn = async () => {
  const res = await fetch(`${process.env.SUPABASE_URL}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { apikey: String(process.env.SUPABASE_ANON_KEY), 'content-type': 'application/json' },
    // Synthetic owner of business A (supabase/seed.sql).
    body: JSON.stringify({ email: 'dueno@seed.test', password: 'seed-clave-local-123' })
  })
  const body = await res.json()
  if (!body.access_token) throw new Error(`Sin sesión del seed: ${JSON.stringify(body)}`)
  return body.access_token as string
}

export type ApiResult = { status: number; body: Record<string, unknown> }

export const api = async (route: keyof typeof routes, body?: unknown, params: Record<string, string> = {}): Promise<ApiResult> => {
  token ??= signIn()
  const event = { cookies: { papeleria_at: await token }, headers: {}, setCookies: [], query: {}, body, context: { params } }
  try {
    return { status: 200, body: (await routes[route](event as never)) as ApiResult['body'] }
  } catch (err) {
    const { statusCode, statusMessage } = err as { statusCode?: number; statusMessage?: string }
    return { status: statusCode ?? 500, body: { statusMessage } }
  }
}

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
  await db`delete from public.products where id = any(${[...createdProducts]}::uuid[])`
  await db`delete from public.product_categories where tenant_id = ${A} and name = any(${[...createdCategories]})`
  createdProducts.clear()
  createdCategories.clear()
}

export const product = async (id: string) =>
  (await db`select sku, name, unit, brand, barcode, active, sale_price::text, min_stock::text, stock_on_hand::text,
                   avg_cost::text, product_type, category_id from public.products where id = ${id}`)[0]!
