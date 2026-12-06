// F0-T9 (S12): restricted write routes require owner or manager (§10.1); sales/hold stays open to any seller.
// SUPABASE_URL is unset: a request that passes authorization fails later (500/400), never with 401/403.
import { test } from 'vitest'
import assert from 'node:assert/strict'

delete process.env.SUPABASE_URL
delete process.env.NUXT_PUBLIC_SUPABASE_URL


const ROLES = { 'tok-owner': 'owner', 'tok-manager': 'manager', 'tok-cashier': 'cashier' }
const provider = {
  async getUser(token) {
    return ROLES[token] ? { status: 'ok', value: { id: `user-${ROLES[token]}`, email: null } } : { status: 'invalid', reason: 'x' }
  },
  async refreshSession() { return { status: 'invalid', reason: 'x' } },
  async resolveContext(token) { return { status: 'ok', context: ROLES[token] ? { tenantId: '00000000-0000-0000-0000-000000000001', role: ROLES[token], permissions: [], tenants: [{ id: '00000000-0000-0000-0000-000000000001', name: 'A', role: ROLES[token] }] } : { tenantId: null, role: null, permissions: [], tenants: [] } } },
  async revokeSession() { return { status: 'ok', value: null } },
  async signIn() { throw new Error('no se usa') }
}

const status = async (handler, method, token) => {
  try {
    await handler({
      method,
      cookies: token ? { papeleria_at: token } : {},
      headers: { 'content-type': 'application/json' },
      setCookies: [],
      query: {},
      body: { items: [{ product_id: 'p', qty: 1, unit_name: 'unidad' }] },
      context: { papeleriaAuthRepository: provider, params: { id: '00000000-0000-0000-0000-000000000000', itemId: '00000000-0000-0000-0000-000000000000' } },
      node: { req: { socket: {} } }
    })
    return 200
  } catch (err) {
    return err.statusCode
  }
}

const RESTRICTED = {
  '../layers/core/server/api/purchases/create.post.ts': 'POST',
  '../layers/core/server/api/purchases/items.patch.ts': 'PATCH',
  // F3-T8: the catalog routes live in the core layer (defineApiHandler with products.edit).
  '../layers/core/server/api/products/catalog-upsert.post.ts': 'POST',
  '../layers/core/server/api/products/conversions-replace.post.ts': 'POST',
  '../layers/core/server/api/inventory/apply.post.ts': 'POST',
  '../layers/core/server/api/inventory/close.post.ts': 'POST',
  'suppliers/save.post.ts': 'POST',
  'suppliers/quotes/create.post.ts': 'POST',
  'suppliers/quotes/[id].patch.ts': 'PATCH',
  'suppliers/quotes/[id]/items.post.ts': 'POST',
  'suppliers/quotes/[id]/items/[itemId].delete.ts': 'DELETE'
}

for (const [file, method] of Object.entries(RESTRICTED)) {
  test(`${file}: cajero 403; encargado y dueño pasan`, async () => {
    const handler = (await import(file.startsWith('../') ? file : `../server/api/${file}`)).default
    assert.equal(await status(handler, method, null), 401, 'sin sesión')
    assert.equal(await status(handler, method, 'tok-cashier'), 403, 'cajero')
    for (const token of ['tok-manager', 'tok-owner']) {
      const s = await status(handler, method, token)
      assert.ok(s !== 401 && s !== 403, `${token} debe pasar (status ${s})`)
    }
  })
}

test('sales/hold: cualquier vendedor pasa la ruta (la RPC autoriza el precio manual)', async () => {
  const handler = (await import('../server/api/sales/hold.post.ts')).default
  assert.equal(await status(handler, 'POST', null), 401)
  const s = await status(handler, 'POST', 'tok-cashier')
  assert.ok(s !== 401 && s !== 403, `cajero debe pasar la ruta (status ${s})`)
})
