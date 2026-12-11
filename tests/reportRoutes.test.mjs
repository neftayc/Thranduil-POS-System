// F0-T6 (S4): owner-only reports and the restock reports are authorized on the server (routes moved to layers/ in F7).
// SUPABASE_URL is unset, so a request that passes authorization fails later (500 «Falta SUPABASE_URL» or a 400
// from query validation); what matters is that 401/403 only happen where they should.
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

const status = async (handler, token) => {
  try {
    await handler({
      method: 'GET',
      cookies: token ? { papeleria_at: token } : {},
      headers: {},
      setCookies: [],
      query: {},
      node: { req: { socket: {} } },
      context: { papeleriaAuthRepository: provider }
    })
    return 200
  } catch (err) {
    return err.statusCode
  }
}

const allowed = s => s !== 401 && s !== 403

const CORE = '../layers/core/server/api/reports'
const CASES = {
  'financial-summary.get.ts': ['owner'],
  'product-profitability.get.ts': ['owner'],
  'executive-profitability.get.ts': ['owner'],
  'sales-restock.get.ts': ['owner', 'manager'],
  // F8-T10: the school restock report moved to the papelería vertical.
  '../layers/verticals/papeleria/server/api/reports/school-restock.get.ts': ['owner', 'manager']
}

for (const [file, roles] of Object.entries(CASES)) {
  test(`${file}: solo ${roles.join(' y ')}`, async () => {
    const handler = (await import(file.startsWith('../') ? file : `${CORE}/${file}`)).default
    assert.equal(await status(handler, null), 401, 'sin sesión')
    for (const [token, role] of Object.entries(ROLES)) {
      const s = await status(handler, token)
      if (roles.includes(role)) assert.ok(allowed(s), `${role} debe pasar (status ${s})`)
      else assert.equal(s, 403, `${role} debe recibir 403`)
    }
  })
}
