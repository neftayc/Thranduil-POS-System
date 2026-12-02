// F0-T1 (S1): /api/school/* checks the session (and the role on writes) before touching the admin client.
// SUPABASE_URL is unset here, so reaching getSupabaseAdminClient() fails with 500 «Falta SUPABASE_URL»:
// that 500 proves the request got past the guard; a 401/403 proves it stopped before any data access.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'

delete process.env.SUPABASE_URL
delete process.env.NUXT_PUBLIC_SUPABASE_URL

const requireNuxt = createRequire(import.meta.resolve('nuxt/package.json'))
const { createJiti } = requireNuxt('jiti')
const h3Stub = new URL('./stubs/h3.mjs', import.meta.url).pathname
const jiti = createJiti(import.meta.url, { alias: { h3: h3Stub } })

const load = name => jiti.import(`../server/api/school/${name}`, { default: true })

const READ_WRITE = {
  'institutions.ts': ['GET', 'POST'],
  'grades.ts': ['GET', 'POST'],
  'sections.ts': ['GET', 'POST'],
  'lists.ts': ['GET', 'POST', 'PATCH'],
  'list-items.ts': ['POST', 'DELETE'],
  'item-brands.ts': ['GET', 'POST', 'DELETE']
}
const READ_ONLY = ['all-lists-stock.get.ts', 'stock-analysis.get.ts']

// Minimal verified-session provider: one valid token per role.
const provider = (roles = { 'tok-owner': 'owner', 'tok-manager': 'manager', 'tok-cashier': 'cashier' }) => ({
  async getUser(token) {
    return roles[token] ? { status: 'ok', value: { id: `user-${roles[token]}`, email: null } } : { status: 'invalid', reason: 'x' }
  },
  async refreshSession() { return { status: 'invalid', reason: 'x' } },
  async resolveRole(token) { return roles[token] ? { status: 'ok', role: roles[token] } : { status: 'missing' } },
  async revokeSession() { return { status: 'ok', value: null } },
  async signIn() { throw new Error('no se usa') },
  async signUp() { throw new Error('no se usa') }
})

const event = (method, token) => ({
  method,
  cookies: token ? { papeleria_at: token } : {},
  headers: {},
  setCookies: [],
  query: { institution_id: 'i', grade_id: 'g', section_id: 's', item_id: 'it', list_id: 'l', id: 'x' },
  body: { name: 'x', list_id: 'l', item_description: 'x', item_id: 'it' },
  node: { req: { socket: {} } },
  context: { papeleriaAuthRepository: provider() }
})

const call = async (handler, method, token) => {
  try {
    await handler(event(method, token))
    return { statusCode: 200 }
  } catch (err) {
    return { statusCode: err.statusCode, message: err.statusMessage }
  }
}

const passedGuard = r => r.statusCode === 500 && r.message === 'Falta SUPABASE_URL'

for (const [file, methods] of Object.entries(READ_WRITE)) {
  test(`${file}: sin sesión 401; cajero lee pero no escribe; dueño y encargado escriben`, async () => {
    const handler = await load(file)
    for (const method of methods) {
      assert.equal((await call(handler, method, null)).statusCode, 401, `${method} sin cookie`)
      assert.equal((await call(handler, method, 'tok-falso')).statusCode, 401, `${method} token inválido`)

      const cashier = await call(handler, method, 'tok-cashier')
      if (method === 'GET') assert.ok(passedGuard(cashier), `GET cajero debe pasar: ${JSON.stringify(cashier)}`)
      else assert.equal(cashier.statusCode, 403, `${method} cajero`)

      for (const token of ['tok-owner', 'tok-manager']) {
        const r = await call(handler, method, token)
        assert.ok(passedGuard(r), `${method} ${token} debe pasar: ${JSON.stringify(r)}`)
      }
    }
  })
}

for (const file of READ_ONLY) {
  test(`${file}: sin sesión 401 antes de leer datos; cualquier rol lee`, async () => {
    const handler = await load(file)
    assert.equal((await call(handler, 'GET', null)).statusCode, 401)
    assert.equal((await call(handler, 'GET', 'tok-falso')).statusCode, 401)
    for (const token of ['tok-cashier', 'tok-manager', 'tok-owner']) {
      assert.ok(passedGuard(await call(handler, 'GET', token)), token)
    }
  })
}

test('stock-analysis: sin sesión responde 401 aunque falte list_id (sin salida temprana antes de autenticar)', async () => {
  const handler = await load('stock-analysis.get.ts')
  const ev = event('GET', null)
  ev.query = {}
  await assert.rejects(handler(ev), { statusCode: 401 })
})
