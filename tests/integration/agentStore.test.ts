import { randomUUID } from 'node:crypto'

import postgres from 'postgres'
import { afterAll, describe, expect, it } from 'vitest'

import { createDb } from '../../layers/core/server/shared/infrastructure/db/client'
import { AgentBusyError, type Operation } from '../../layers/modules/agent/server/application/contracts'
import { makeDrizzleAgentStore } from '../../layers/modules/agent/server/infrastructure/drizzleAgentStore'

// F8-T4 (D18): the agent's state is in the database, per business, and only one instance processes at a time.
const url = process.env.DATABASE_URL
const adminUrl = process.env.DATABASE_ADMIN_URL ?? 'postgresql://postgres:postgres@127.0.0.1:54322/postgres'
const A = '00000000-0000-0000-0000-000000000001'
const B = '00000000-0000-0000-0000-0000000000a1'

describe.skipIf(!url)('agent store in the database', () => {
  const admin = postgres(adminUrl, { max: 2, prepare: false })
  const main = createDb(url ?? 'postgresql://unused@127.0.0.1:1/x')
  const lock = createDb(url ?? 'postgresql://unused@127.0.0.1:1/x')
  const store = (tenant: string) => makeDrizzleAgentStore(async () => tenant, { db: main.db, lockDb: lock.db })
  const ids: string[] = []
  const op = (extra: Record<string, unknown> = {}) => {
    const id = randomUUID()
    ids.push(id)
    return { id, state: 'pending_review', ...extra } as unknown as Operation
  }
  afterAll(async () => {
    await admin`delete from public.agent_operations where id = any(${ids}::uuid[])`
    await admin.end({ timeout: 5 })
    await main.close()
    await lock.close()
  })

  it('keeps each business apart', async () => {
    const record = op()
    await store(A).saveOperation(record)
    expect((await store(A).getOperation(record.id))?.id).toBe(record.id)
    expect(await store(B).getOperation(record.id)).toBeNull()
    expect((await store(B).listOperations()).some(o => o.id === record.id)).toBe(false)
  })

  it('is busy while another instance holds the business, and free for other businesses', async () => {
    let release!: () => void
    const held = admin.begin(async (tx) => {
      await tx`select pg_advisory_xact_lock(hashtextextended(${`agent:${A}`}, 0))`
      await new Promise<void>((resolve) => { release = resolve })
    })
    await new Promise(resolve => setTimeout(resolve, 100))
    await expect(store(A).exclusive(async () => 'ran')).rejects.toBeInstanceOf(AgentBusyError)
    expect(await store(B).exclusive(async () => 'ran')).toBe('ran')
    release()
    await held
    expect(await store(A).exclusive(async () => 'ran')).toBe('ran')
  })

  it('is busy in the same instance while its own work runs', async () => {
    let release!: () => void
    const first = store(A).exclusive(() => new Promise<string>((resolve) => { release = () => resolve('first') }))
    await new Promise(resolve => setTimeout(resolve, 100))
    await expect(store(A).exclusive(async () => 'second')).rejects.toBeInstanceOf(AgentBusyError)
    release()
    expect(await first).toBe('first')
  })

  it('stays busy while a sale dispatch was left unsettled, until a person reconciles it', async () => {
    const record = op({ state: 'executing', execution: { settled: false } })
    await store(A).saveOperation(record)
    await expect(store(A).exclusive(async () => 'ran')).rejects.toBeInstanceOf(AgentBusyError)
    await store(A).saveOperation({ ...record, execution: { settled: true } } as unknown as Operation)
    expect(await store(A).exclusive(async () => 'ran')).toBe('ran')
  })
})
