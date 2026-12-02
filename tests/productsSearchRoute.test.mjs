// F0-T8 (S10): products/search needs a verified session and no longer uses the admin client.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { readFile } from 'node:fs/promises'

delete process.env.SUPABASE_URL
delete process.env.NUXT_PUBLIC_SUPABASE_URL

const requireNuxt = createRequire(import.meta.resolve('nuxt/package.json'))
const { createJiti } = requireNuxt('jiti')
const h3Stub = new URL('./stubs/h3.mjs', import.meta.url).pathname
const jiti = createJiti(import.meta.url, { alias: { h3: h3Stub } })

const provider = {
  async getUser(token) {
    return token === 'tok-cashier' ? { status: 'ok', value: { id: 'user-cashier', email: null } } : { status: 'invalid', reason: 'x' }
  },
  async refreshSession() { return { status: 'invalid', reason: 'x' } },
  async resolveRole() { return { status: 'ok', role: 'cashier' } },
  async revokeSession() { return { status: 'ok', value: null } },
  async signIn() { throw new Error('no se usa') }
}

const run = async (handler, token, q) => {
  try {
    return { value: await handler({ method: 'GET', cookies: token ? { papeleria_at: token } : {}, headers: {}, setCookies: [], query: { q }, node: { req: { socket: {} } }, context: { papeleriaAuthRepository: provider } }) }
  } catch (err) {
    return { statusCode: err.statusCode, message: err.statusMessage }
  }
}

test('products/search: 401 sin sesión, incluso con una consulta corta', async () => {
  const handler = await jiti.import('../server/api/products/search.get.ts', { default: true })
  assert.equal((await run(handler, null, 'cuaderno')).statusCode, 401)
  assert.equal((await run(handler, null, 'x')).statusCode, 401)
  assert.equal((await run(handler, 'tok-falso', 'cuaderno')).statusCode, 401)
})

test('products/search: con sesión usa el cliente de usuario, no el admin', async () => {
  const handler = await jiti.import('../server/api/products/search.get.ts', { default: true })
  assert.deepEqual((await run(handler, 'tok-cashier', 'x')).value, [])
  const r = await run(handler, 'tok-cashier', 'cuaderno')
  assert.equal(r.message, 'Falta SUPABASE_URL') // reached getSupabaseUserClient
  const source = await readFile(new URL('../server/api/products/search.get.ts', import.meta.url), 'utf8')
  assert.doesNotMatch(source, /getSupabaseAdminClient/)
})
