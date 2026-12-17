import { createHash, randomUUID } from 'node:crypto'

import postgres from 'postgres'
import { afterAll, describe, expect, it } from 'vitest'

import { createDb } from '../../layers/core/server/shared/infrastructure/db/client'
import { makeSealer, makeSellerSessions, MAX_APPROVAL_FAILURES } from '../../layers/modules/agent/server/application/sellerSessions'
import { makeDrizzleSellerSessionStore } from '../../layers/modules/agent/server/infrastructure/drizzleSellerSessionStore'

// /vincular with several server instances: each one below has its own connections and shares only the database.
const url = process.env.DATABASE_URL
const adminUrl = process.env.DATABASE_ADMIN_URL ?? 'postgresql://postgres:postgres@127.0.0.1:54322/postgres'
const A = '00000000-0000-0000-0000-000000000001'
const B = '00000000-0000-0000-0000-000000000002'
const WINDOW = 600_000

describe.skipIf(!url)('seller sessions across instances', () => {
  const admin = postgres(adminUrl, { max: 1, prepare: false })
  const user = randomUUID()
  const keys: string[] = []
  const codes: string[] = []
  const clients: ReturnType<typeof createDb>[] = []
  const client = () => {
    const value = createDb(url ?? 'postgresql://unused@127.0.0.1:1/x', { max: 3 })
    clients.push(value)
    return value.db
  }
  const storeOn = (db: ReturnType<typeof client>, lockDb: ReturnType<typeof client>, tenant = A) =>
    makeDrizzleSellerSessionStore(async () => tenant, { db, lockDb })
  const one = { db: client(), lockDb: client() }
  const two = { db: client(), lockDb: client() }

  let refreshes = 0
  const tokens = (ttl: number) => ({ access_token: randomUUID(), refresh_token: randomUUID(), expires_at: Math.floor(Date.now() / 1000) + ttl })
  const auth = {
    signIn: async (_email: string, password: string) => {
      await new Promise(resolve => setTimeout(resolve, 20))
      if (password !== 'buena') throw new Error('invalid')
      return tokens(30) // about to expire: the first use refreshes it
    },
    refresh: async () => {
      refreshes++
      await new Promise(resolve => setTimeout(resolve, 50))
      return tokens(3600)
    },
    profile: async () => ({ user_id: user, name: 'Ana', role: 'cashier', banned: false }),
    signOut: async () => {}
  }
  const sealer = makeSealer('clave-de-prueba-no-es-un-secreto-real-0123456789')
  const instances = [one, two].map(i => makeSellerSessions({ store: storeOn(i.db, i.lockDb), auth, sealer, limits: { perIp: 1000, perEmail: 1000 } }))
  const start = async () => {
    const started = await instances[0]!.start('http://localhost/vincular')
    codes.push(started.user_code.replace('-', ''))
    return started
  }
  const key = () => {
    const value = `test:${randomUUID()}`
    keys.push(createHash('sha256').update(value).digest('hex'))
    return value
  }

  afterAll(async () => {
    for (const mail of ['ana@x.pe|test', 'test']) {
      for (const kind of ['email', 'ip']) keys.push(createHash('sha256').update(`${kind}:${mail}`).digest('hex'))
    }
    await admin`delete from public.agent_identification_failures where key_hash = any(${keys})`
    await admin`delete from public.agent_seller_sessions where data->>'user_id' = ${user}`
    await admin`delete from public.agent_identifications where user_code = any(${codes})`
    await admin.end({ timeout: 5 })
    await Promise.all(clients.map(c => c.close()))
  })

  it('creates one session per code, delivers it once and refreshes its token once', async () => {
    const started = await start()
    const approvals = await Promise.allSettled([0, 1, 0, 1].map(i => instances[i]!.approve(started.user_code, 'ana@x.pe', 'buena', 'test')))
    const approved = approvals.filter(r => r.status === 'fulfilled')
    expect(approved).toHaveLength(1)
    const match = approved[0]!.value.match_code
    const polls = await Promise.all([0, 1, 0, 1].map(i => instances[i]!.status(started.identification_id, match)))
    const delivered = polls.flatMap(p => p.status === 'approved' ? [p.session] : [])
    expect(delivered).toHaveLength(1)
    await Promise.all([0, 1, 0, 1].map(i => instances[i]!.resolve(delivered[0]!)))
    expect(refreshes).toBe(1)
  })

  it('counts every wrong password of a code, whichever instance receives it', async () => {
    const started = await start()
    const results: PromiseSettledResult<unknown>[] = []
    for (let round = 0; round < MAX_APPROVAL_FAILURES + 2; round++) {
      results.push(...await Promise.allSettled([0, 1, 0, 1].map(i => instances[i]!.approve(started.user_code, 'ana@x.pe', 'mala', 'test'))))
    }
    const attempts = results.filter(r => r.status === 'rejected' && /incorrectos|Demasiados/.test((r.reason as Error).message))
    expect(attempts).toHaveLength(MAX_APPROVAL_FAILURES)
    expect(await instances[1]!.status(started.identification_id)).toEqual({ status: 'denied' })
  })

  it('answers at once when the code is taken, so a burst never keeps a seller waiting', async () => {
    const started = await start()
    let release!: () => void
    const held = storeOn(two.db, two.lockDb).exclusive(`code:${started.user_code.replace('-', '')}`, () => new Promise<void>((resolve) => { release = resolve }))
    await new Promise(resolve => setTimeout(resolve, 100))
    const burst = await Promise.allSettled(Array.from({ length: 12 }, () => instances[0]!.approve(started.user_code, 'ana@x.pe', 'buena', 'test')))
    expect(burst.every(r => r.status === 'rejected' && /otro intento en curso/.test((r.reason as Error).message))).toBe(true)
    release()
    await held
  })

  it('shares the failure counters between instances, per business, and restarts them after the window', async () => {
    const failed = key()
    const first = storeOn(one.db, one.lockDb)
    const second = storeOn(two.db, two.lockDb)
    await Promise.all(Array.from({ length: 10 }, (_, i) => (i % 2 ? first : second).addFailure(failed, WINDOW)))
    expect(await first.countFailures(failed, WINDOW)).toBe(10)
    expect(await second.countFailures(failed, WINDOW)).toBe(10)
    expect(await storeOn(one.db, one.lockDb, B).countFailures(failed, WINDOW)).toBe(0)
    await admin`update public.agent_identification_failures set since = now() - interval '11 minutes' where key_hash = any(${keys})`
    expect(await first.countFailures(failed, WINDOW)).toBe(0)
    await first.addFailure(failed, WINDOW)
    expect(await second.countFailures(failed, WINDOW)).toBe(1)
  })
})
