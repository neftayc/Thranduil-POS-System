// F0-T9 (S12): restricted write routes require owner or manager (§10.1); sales/hold stays open to any seller.
// SUPABASE_URL is unset: a request that passes authorization fails later (500/400), never with 401/403.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'

delete process.env.SUPABASE_URL
delete process.env.NUXT_PUBLIC_SUPABASE_URL

const requireNuxt = createRequire(import.meta.resolve('nuxt/package.json'))
const { createJiti } = requireNuxt('jiti')
const h3Stub = new URL('./stubs/h3.mjs', import.meta.url).pathname
const jiti = createJiti(import.meta.url, { alias: { h3: h3Stub } })

const ROLES = { 'tok-owner': 'owner', 'tok-manager': 'manager', 'tok-cashier': 'cashier' }
const provider = {
  async getUser(token) {
    return ROLES[token] ? { status: 'ok', value: { id: `user-${ROLES[token]}`, email: null } } : { status: 'invalid', reason: 'x' }
  },
  async refreshSession() { return { status: 'invalid', reason: 'x' } },
  async resolveRole(token) { return ROLES[token] ? { status: 'ok', role: ROLES[token] } : { status: 'missing' } },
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
  'purchases/create.post.ts': 'POST',
  'purchases/items.patch.ts': 'PATCH',
  'products/catalog-upsert.post.ts': 'POST',
  'products/conversions-replace.post.ts': 'POST',
  'inventory/apply.post.ts': 'POST',
  'inventory/close.post.ts': 'POST',
  'suppliers/save.post.ts': 'POST',
  'suppliers/quotes/create.post.ts': 'POST',
  'suppliers/quotes/[id].patch.ts': 'PATCH',
  'suppliers/quotes/[id]/items.post.ts': 'POST',
  'suppliers/quotes/[id]/items/[itemId].delete.ts': 'DELETE'
}

for (const [file, method] of Object.entries(RESTRICTED)) {
  test(`${file}: cajero 403; encargado y dueño pasan`, async () => {
    const handler = await jiti.import(`../server/api/${file}`, { default: true })
    assert.equal(await status(handler, method, null), 401, 'sin sesión')
    assert.equal(await status(handler, method, 'tok-cashier'), 403, 'cajero')
    for (const token of ['tok-manager', 'tok-owner']) {
      const s = await status(handler, method, token)
      assert.ok(s !== 401 && s !== 403, `${token} debe pasar (status ${s})`)
    }
  })
}

test('sales/hold: cualquier vendedor pasa la ruta (la RPC autoriza el precio manual)', async () => {
  const handler = await jiti.import('../server/api/sales/hold.post.ts', { default: true })
  assert.equal(await status(handler, 'POST', null), 401)
  const s = await status(handler, 'POST', 'tok-cashier')
  assert.ok(s !== 401 && s !== 403, `cajero debe pasar la ruta (status ${s})`)
})
