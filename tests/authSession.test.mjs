// F0-T1a (D64): verified POS session. Uses an in-memory identity provider; no network.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'

const requireNuxt = createRequire(import.meta.resolve('nuxt/package.json'))
const { createJiti } = requireNuxt('jiti')
const h3Stub = new URL('./stubs/h3.mjs', import.meta.url).pathname
const jiti = createJiti(import.meta.url, { alias: { h3: h3Stub } })

const { resolveSession, signOutSession, makeRefreshCoalescer, isSessionFailure } =
  await jiti.import('../server/modules/auth/app/session.ts')
const { signIn } = await jiti.import('../server/modules/auth/app/signIn.ts')

const b64 = obj => Buffer.from(JSON.stringify(obj)).toString('base64url')
const jwt = (payload) => `${b64({ alg: 'HS256' })}.${b64(payload)}.firma`

// Fake Supabase Auth. Access tokens are JWT-shaped so the expiry hint can be read; only `valid` decides identity.
function fakeProvider() {
  const state = {
    users: { 'ana@tienda.pe': { id: 'user-ana', password: 'clave-ana', role: 'cashier' } },
    access: new Map(), // token -> { userId, sessionId }
    refresh: new Map(), // token -> { userId, sessionId, used: boolean }
    revokedSessions: new Set(),
    down: false,
    roleDown: false,
    calls: { getUser: 0, refresh: 0, revoke: 0, resolveRole: 0 },
    n: 0
  }
  const unavailable = { status: 'unavailable', reason: 'proveedor caído' }

  const issue = (userId, sessionId, expInSeconds = 3600) => {
    const n = ++state.n
    const access = jwt({ sub: userId, exp: Math.floor(Date.now() / 1000) + expInSeconds, n })
    const refresh = `refresh-${n}`
    state.access.set(access, { userId, sessionId })
    state.refresh.set(refresh, { userId, sessionId, used: false })
    return { access_token: access, refresh_token: refresh, expires_in: expInSeconds }
  }

  const repo = {
    async signIn(email, password) {
      const user = state.users[email]
      if (!user || user.password !== password) throw Object.assign(new Error('Invalid login credentials'), { statusCode: 401 })
      const session = issue(user.id, `s-${++state.n}`)
      return { session, user: { id: user.id, email } }
    },
    async signUp() { throw new Error('no se usa') },
    async resolveRole(token) {
      state.calls.resolveRole++
      if (state.roleDown) return unavailable
      const entry = state.access.get(token)
      const user = Object.values(state.users).find(u => u.id === entry?.userId)
      return user?.role ? { status: 'ok', role: user.role } : { status: 'missing' }
    },
    async getUser(token) {
      state.calls.getUser++
      if (state.down) return unavailable
      const entry = state.access.get(token)
      if (!entry || state.revokedSessions.has(entry.sessionId)) return { status: 'invalid', reason: 'invalid JWT' }
      const email = Object.keys(state.users).find(e => state.users[e].id === entry.userId)
      return { status: 'ok', value: { id: entry.userId, email } }
    },
    async refreshSession(token) {
      state.calls.refresh++
      await new Promise(r => setTimeout(r, 5))
      if (state.down) return unavailable
      const entry = state.refresh.get(token)
      if (!entry || state.revokedSessions.has(entry.sessionId)) return { status: 'invalid', reason: 'Invalid Refresh Token' }
      if (entry.used) return { status: 'reused', reason: 'Already Used' }
      entry.used = true
      const session = issue(entry.userId, entry.sessionId)
      const email = Object.keys(state.users).find(e => state.users[e].id === entry.userId)
      return { status: 'ok', value: { session, user: { id: entry.userId, email } } }
    },
    async revokeSession(token) {
      state.calls.revoke++
      if (state.down) return unavailable
      const entry = state.access.get(token)
      if (!entry) return { status: 'invalid', reason: 'invalid JWT' }
      state.revokedSessions.add(entry.sessionId)
      return { status: 'ok', value: null }
    }
  }

  return { repo, state, issue }
}

const expectFailure = async (promise, statusCode, clearCookies) => {
  await assert.rejects(promise, (err) => {
    assert.ok(isSessionFailure(err), `se esperaba un fallo de sesión: ${err?.message}`)
    assert.equal(err.statusCode, statusCode)
    assert.equal(err.clearCookies, clearCookies)
    return true
  })
}

test('login válido entrega sesión y rol; inválido responde 401', async () => {
  const { repo } = fakeProvider()
  const ok = await signIn(repo, { email: 'ana@tienda.pe', password: 'clave-ana' })
  assert.equal(ok.role, 'cashier')
  assert.ok(ok.session.access_token)

  await assert.rejects(signIn(repo, { email: 'ana@tienda.pe', password: 'mala' }), { statusCode: 401 })
  await assert.rejects(signIn(repo, { email: '', password: '' }), { statusCode: 400 })
})

test('login sin rol responde 403 y revoca la sesión recién creada (sin cajero por defecto)', async () => {
  const { repo, state } = fakeProvider()
  state.users['ana@tienda.pe'].role = ''
  await assert.rejects(signIn(repo, { email: 'ana@tienda.pe', password: 'clave-ana' }), { statusCode: 403 })
  assert.equal(state.revokedSessions.size, 1)
})

test('login con el rol indisponible responde 503, no 403 ni cajero', async () => {
  const { repo, state } = fakeProvider()
  state.roleDown = true
  await assert.rejects(signIn(repo, { email: 'ana@tienda.pe', password: 'clave-ana' }), { statusCode: 503 })
  assert.equal(state.revokedSessions.size, 1)
})

test('identidad ausente responde 401', async () => {
  const { repo, state } = fakeProvider()
  await expectFailure(resolveSession(repo, makeRefreshCoalescer(), { accessToken: '', refreshToken: '' }), 401, false)
  assert.equal(state.calls.getUser, 0)
})

test('un JWT con sub falso pero sin respaldo del proveedor responde 401 (no se confía en el payload)', async () => {
  const { repo } = fakeProvider()
  const forged = jwt({ sub: 'user-ana', exp: Math.floor(Date.now() / 1000) + 3600 })
  await expectFailure(resolveSession(repo, makeRefreshCoalescer(), { accessToken: forged, refreshToken: '' }), 401, true)
})

test('sesión válida se verifica con el proveedor y no renueva', async () => {
  const { repo, state, issue } = fakeProvider()
  const s = issue('user-ana', 's1')
  const result = await resolveSession(repo, makeRefreshCoalescer(), { accessToken: s.access_token, refreshToken: s.refresh_token })
  assert.equal(result.user.id, 'user-ana')
  assert.equal(result.renewed, null)
  assert.equal(state.calls.getUser, 1)
  assert.equal(state.calls.refresh, 0)
})

test('token por vencer se renueva y devuelve las nuevas cookies', async () => {
  const { repo, issue } = fakeProvider()
  const s = issue('user-ana', 's1', 30)
  const result = await resolveSession(repo, makeRefreshCoalescer(), { accessToken: s.access_token, refreshToken: s.refresh_token })
  assert.ok(result.renewed)
  assert.notEqual(result.accessToken, s.access_token)
  assert.equal(result.user.id, 'user-ana')
})

test('token de acceso rechazado con renovación válida se recupera', async () => {
  const { repo, state, issue } = fakeProvider()
  const s = issue('user-ana', 's1')
  state.access.delete(s.access_token)
  const result = await resolveSession(repo, makeRefreshCoalescer(), { accessToken: s.access_token, refreshToken: s.refresh_token })
  assert.ok(result.renewed)
})

test('renovación definitivamente rechazada responde 401 y limpia cookies', async () => {
  const { repo } = fakeProvider()
  await expectFailure(resolveSession(repo, makeRefreshCoalescer(), { accessToken: '', refreshToken: 'refresh-inexistente' }), 401, true)
})

test('fallo temporal del proveedor responde 503 y conserva las cookies', async () => {
  const { repo, state, issue } = fakeProvider()
  const s = issue('user-ana', 's1')
  state.down = true
  await expectFailure(resolveSession(repo, makeRefreshCoalescer(), { accessToken: s.access_token, refreshToken: s.refresh_token }), 503, false)
  await expectFailure(resolveSession(repo, makeRefreshCoalescer(), { accessToken: '', refreshToken: s.refresh_token }), 503, false)

  // Al volver el proveedor, la misma sesión sigue funcionando.
  state.down = false
  const result = await resolveSession(repo, makeRefreshCoalescer(), { accessToken: s.access_token, refreshToken: s.refresh_token })
  assert.equal(result.user.id, 'user-ana')
})

test('renovación concurrente desde dos pestañas: una sola llamada y ambas quedan con sesión válida', async () => {
  const { repo, state, issue } = fakeProvider()
  const s = issue('user-ana', 's1', 30)
  const coalescer = makeRefreshCoalescer()
  const [a, b] = await Promise.all([
    resolveSession(repo, coalescer, { accessToken: s.access_token, refreshToken: s.refresh_token }),
    resolveSession(repo, coalescer, { accessToken: s.access_token, refreshToken: s.refresh_token })
  ])
  assert.equal(state.calls.refresh, 1)
  assert.equal(a.accessToken, b.accessToken)
  assert.equal(a.renewed.refresh_token, b.renewed.refresh_token)
})

test('token de renovación ya rotado por otra instancia responde 401 sin borrar las cookies nuevas', async () => {
  const { repo, issue } = fakeProvider()
  const s = issue('user-ana', 's1', 30)
  await resolveSession(repo, makeRefreshCoalescer(), { accessToken: s.access_token, refreshToken: s.refresh_token })
  // Otra instancia del servidor (sin memoria compartida) recibe el token viejo.
  await expectFailure(resolveSession(repo, makeRefreshCoalescer(), { accessToken: '', refreshToken: s.refresh_token }), 401, false)
})

test('salir revoca solo la sesión de este terminal; el otro sigue operativo', async () => {
  const { repo, issue } = fakeProvider()
  const caja1 = issue('user-ana', 'caja-1')
  const caja2 = issue('user-ana', 'caja-2')
  const coalescer = makeRefreshCoalescer()

  const out = await signOutSession(repo, coalescer, { accessToken: caja1.access_token, refreshToken: caja1.refresh_token })
  assert.deepEqual(out, { revoked: true, reason: null })

  await expectFailure(resolveSession(repo, coalescer, { accessToken: caja1.access_token, refreshToken: caja1.refresh_token }), 401, true)
  const other = await resolveSession(repo, coalescer, { accessToken: caja2.access_token, refreshToken: caja2.refresh_token })
  assert.equal(other.user.id, 'user-ana')
})

test('salir con el token de acceso vencido revoca la sesión correcta usando la renovación', async () => {
  const { repo, state, issue } = fakeProvider()
  const s = issue('user-ana', 's1')
  state.access.delete(s.access_token) // vencido
  const out = await signOutSession(repo, makeRefreshCoalescer(), { accessToken: s.access_token, refreshToken: s.refresh_token })
  assert.equal(out.revoked, true)
  assert.ok(state.revokedSessions.has('s1'))
})

test('salir con el proveedor caído informa que no se confirmó la revocación', async () => {
  const { repo, state, issue } = fakeProvider()
  const s = issue('user-ana', 's1')
  state.down = true
  const out = await signOutSession(repo, makeRefreshCoalescer(), { accessToken: s.access_token, refreshToken: s.refresh_token })
  assert.equal(out.revoked, false)
  assert.ok(out.reason)
})

// ---- HTTP glue (server/utils/auth.ts) over a fake h3 event ----
const auth = await jiti.import('../server/utils/auth.ts')

const fakeEvent = (repo, cookies = {}) => ({
  cookies: { ...cookies },
  headers: {},
  setCookies: [],
  node: { req: { socket: {} } },
  context: { papeleriaAuthRepository: repo }
})

test('una petición verifica la identidad una sola vez y la reutiliza en token, usuario y rol', async () => {
  const { repo, state, issue } = fakeProvider()
  const s = issue('user-ana', 's1')
  const event = fakeEvent(repo, { papeleria_at: s.access_token, papeleria_rt: s.refresh_token })

  assert.equal(await auth.requireAccessToken(event), s.access_token)
  assert.equal(await auth.getUserIdFromAccessToken(event), 'user-ana')
  assert.equal(await auth.getUserRole(event), 'cashier')
  assert.equal(await auth.getUserRole(event), 'cashier')
  assert.equal(state.calls.getUser, 1)
  assert.equal(state.calls.resolveRole, 1)
})

test('ningún efecto (cliente admin, IA) corre si la sesión es inválida', async () => {
  const { repo } = fakeProvider()
  const event = fakeEvent(repo, { papeleria_at: jwt({ sub: 'user-ana' }) })
  let effects = 0
  const handler = async () => {
    await auth.requireAccessToken(event)
    effects++ // stands for getSupabaseAdminClient() / OpenAI
  }
  await assert.rejects(handler(), { statusCode: 401 })
  assert.equal(effects, 0)
  assert.ok(event.setCookies.some(c => c.deleted && c.name === 'papeleria_at'))
})

test('la renovación guarda cookies HttpOnly, SameSite=Lax y Secure en HTTPS', async () => {
  const { repo, issue } = fakeProvider()
  const s = issue('user-ana', 's1', 30)
  const event = fakeEvent(repo, { papeleria_at: s.access_token, papeleria_rt: s.refresh_token })
  event.headers['x-forwarded-proto'] = 'https'
  const token = await auth.requireAccessToken(event)
  assert.notEqual(token, s.access_token)
  const at = event.setCookies.find(c => c.name === 'papeleria_at')
  assert.equal(at.value, token)
  assert.deepEqual(
    { httpOnly: at.options.httpOnly, sameSite: at.options.sameSite, secure: at.options.secure },
    { httpOnly: true, sameSite: 'lax', secure: true }
  )
})

test('503 del proveedor no borra las cookies', async () => {
  const { repo, state, issue } = fakeProvider()
  const s = issue('user-ana', 's1')
  state.down = true
  const event = fakeEvent(repo, { papeleria_at: s.access_token, papeleria_rt: s.refresh_token })
  await assert.rejects(auth.requireAccessToken(event), { statusCode: 503 })
  assert.equal(event.setCookies.length, 0)
})

test('rol ausente → 403, rol indisponible → 503, requireRole filtra', async () => {
  const { repo, state, issue } = fakeProvider()
  const s = issue('user-ana', 's1')
  const cookies = { papeleria_at: s.access_token, papeleria_rt: s.refresh_token }

  await assert.rejects(auth.requireRole(fakeEvent(repo, cookies), ['owner', 'manager']), { statusCode: 403 })
  await assert.rejects(auth.requireOwner(fakeEvent(repo, cookies)), { statusCode: 403 })
  const ok = await auth.requireRole(fakeEvent(repo, cookies), ['owner', 'cashier'])
  assert.deepEqual(ok, { accessToken: s.access_token, userId: 'user-ana', role: 'cashier' })

  state.roleDown = true
  await assert.rejects(auth.getUserRole(fakeEvent(repo, cookies)), { statusCode: 503 })
  state.roleDown = false
  state.users['ana@tienda.pe'].role = ''
  await assert.rejects(auth.getUserRole(fakeEvent(repo, cookies)), { statusCode: 403 })
})

test('salir limpia las cookies aunque el proveedor no confirme', async () => {
  const { repo, state, issue } = fakeProvider()
  const s = issue('user-ana', 's1')
  state.down = true
  const event = fakeEvent(repo, { papeleria_at: s.access_token, papeleria_rt: s.refresh_token })
  const out = await auth.signOutCurrentSession(event)
  assert.equal(out.revoked, false)
  assert.deepEqual(event.cookies, {})
})

test('tras salir, las cookies viejas del mismo terminal ya no abren sesión (ni renovando enseguida)', async () => {
  const { repo, issue } = fakeProvider()
  const s = issue('user-ana', 's1', 30)
  const coalescer = makeRefreshCoalescer()
  // Una renovación reciente con el mismo token no debe quedar guardada para después de la salida.
  const renewed = await resolveSession(repo, coalescer, { accessToken: s.access_token, refreshToken: s.refresh_token })
  await signOutSession(repo, coalescer, { accessToken: renewed.accessToken, refreshToken: renewed.renewed.refresh_token })
  await expectFailure(resolveSession(repo, coalescer, { accessToken: s.access_token, refreshToken: s.refresh_token }), 401, true)
})
