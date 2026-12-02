// F0-T3 (S11): utiles/analyze-image and utiles/match accept only a verified session.
// The removed `x-webhook-token` header and arbitrary `Authorization: Bearer` values no longer open them.
// SUPABASE_URL is unset: reaching getSupabaseUserClient() fails with 500 «Falta SUPABASE_URL», which proves the
// request passed authentication; a 401 proves it stopped before reading the body or calling OpenAI.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'

delete process.env.SUPABASE_URL
delete process.env.NUXT_PUBLIC_SUPABASE_URL
delete process.env.OPENAI_API_KEY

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
  async signIn() { throw new Error('no se usa') },
  async signUp() { throw new Error('no se usa') }
}

const event = ({ headers = {}, cookie } = {}) => {
  let bodyReads = 0
  const ev = {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    cookies: cookie ? { papeleria_at: cookie } : {},
    setCookies: [],
    node: { req: { socket: {} } },
    context: { papeleriaAuthRepository: provider },
    get body() {
      bodyReads++
      return { image: 'aGVsbG8=', items: [{ qty: 1, item: 'lápiz' }] }
    }
  }
  return { ev, bodyReads: () => bodyReads }
}

const call = async (handler, opts) => {
  const { ev, bodyReads } = event(opts)
  try {
    await handler(ev)
    return { statusCode: 200, bodyReads: bodyReads() }
  } catch (err) {
    return { statusCode: err.statusCode, message: err.statusMessage, bodyReads: bodyReads() }
  }
}

for (const route of ['analyze-image.post.ts', 'match.post.ts']) {
  test(`${route}: x-webhook-token y Bearer arbitrario responden 401 sin leer el cuerpo`, async () => {
    const handler = await jiti.import(`../server/api/utiles/${route}`, { default: true })

    for (const headers of [{ 'x-webhook-token': 'x' }, { authorization: 'Bearer cualquiera' }, {}]) {
      const r = await call(handler, { headers })
      assert.equal(r.statusCode, 401, JSON.stringify(headers))
      assert.equal(r.bodyReads, 0, `no debe leer el cuerpo: ${JSON.stringify(headers)}`)
    }

    // A forged cookie is rejected too (F0-T1a verification).
    assert.equal((await call(handler, { cookie: 'tok-falso' })).statusCode, 401)
  })

  test(`${route}: con sesión verificada pasa la autenticación`, async () => {
    const handler = await jiti.import(`../server/api/utiles/${route}`, { default: true })
    const r = await call(handler, { cookie: 'tok-cashier', headers: { 'x-webhook-token': 'ignorado' } })
    assert.equal(r.statusCode, 500)
    assert.equal(r.message, 'Falta SUPABASE_URL')
  })
}
