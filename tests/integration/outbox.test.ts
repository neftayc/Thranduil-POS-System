import { sql } from 'drizzle-orm'
import postgres from 'postgres'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { createDb } from '../../layers/core/server/shared/infrastructure/db/client'
import {
  createEventPublisher,
  createOutboxDispatcher,
  createSubscriberRegistry,
  outboxPendingAlert,
  type SubscriberHandler
} from '../../layers/core/server/shared/infrastructure/outbox'
import { createUnitOfWork } from '../../layers/core/server/shared/infrastructure/unitOfWork'

// Needs the local Supabase: DATABASE_URL (app_backend) for the code under test and an owner connection for the probe
// table and for inspecting rows. Skipped when DATABASE_URL is not set.
const url = process.env.DATABASE_URL
const adminUrl = process.env.DATABASE_ADMIN_URL ?? 'postgresql://postgres:postgres@127.0.0.1:54322/postgres'
const TABLE = 'zz_outbox_effects'
const TENANT = '00000000-0000-0000-0000-000000000001'
const TYPE = 'zz.test.happened'

describe.skipIf(!url)('outbox', () => {
  const admin = postgres(adminUrl, { max: 1, prepare: false })
  const a = createDb(url ?? 'postgresql://unused@127.0.0.1:1/x', { max: 1 })
  // A second client (own connection) for the concurrency test.
  const b = createDb(url ?? 'postgresql://unused@127.0.0.1:1/x', { max: 1 })
  const uowA = createUnitOfWork(() => a.db)
  const ctx = { tenantId: TENANT, userId: '11111111-1111-1111-1111-111111111111' }

  beforeAll(async () => {
    await admin.unsafe(`drop table if exists public.${TABLE}`)
    await admin.unsafe(`create table public.${TABLE} (event_id uuid not null, subscriber text not null)`)
    await admin.unsafe(`alter table public.${TABLE} enable row level security`)
    await admin.unsafe(`grant select, insert, update, delete on public.${TABLE} to app_backend`)
    await admin.unsafe(`create policy probe_all on public.${TABLE} for all to app_backend using (true) with check (true)`)
  })

  beforeEach(async () => {
    await admin.unsafe('delete from public.outbox_events')
    await admin.unsafe(`delete from public.${TABLE}`)
  })

  afterAll(async () => {
    await admin.unsafe('delete from public.outbox_events')
    await admin.unsafe(`drop table if exists public.${TABLE}`)
    await admin.end({ timeout: 5 })
    await a.close()
    await b.close()
  })

  const effect = (subscriber: string): SubscriberHandler => async (event, tx) => {
    await tx.execute(sql`insert into public.zz_outbox_effects (event_id, subscriber) values (${event.id}::uuid, ${subscriber})`)
  }

  const setup = (handlers: Record<string, SubscriberHandler>) => {
    const registry = createSubscriberRegistry()
    for (const [id, handler] of Object.entries(handlers)) registry.subscribe(TYPE, id, handler)
    return {
      registry,
      publisher: createEventPublisher(registry),
      dispatcher: createOutboxDispatcher({ getClient: () => a.db, uow: uowA, registry })
    }
  }

  const publish = (publisher: ReturnType<typeof createEventPublisher>, payload: unknown = { n: 1 }) =>
    uowA.run(ctx, tx => publisher.publish(tx, { tenantId: TENANT, type: TYPE, payload }))

  const effectsOf = async (eventId: string) =>
    (await admin.unsafe(`select subscriber from public.${TABLE} where event_id = '${eventId}' order by subscriber`)).map(
      r => r.subscriber as string
    )

  const delivery = async (eventId: string, subscriber: string) => {
    const [row] = await admin.unsafe(
      `select attempts, last_error, claimed_at, acked_at, next_attempt_at from public.outbox_deliveries
       where event_id = '${eventId}' and subscriber_id = '${subscriber}'`
    )
    return row!
  }

  it('delivers a committed event to every subscriber, once', async () => {
    const { publisher, dispatcher } = setup({ 'test.first': effect('first'), 'test.second': effect('second') })
    const eventId = await publish(publisher, { sale: 42 })

    const result = await dispatcher.dispatchPending()
    expect(result).toEqual({ claimed: 2, acked: 2, failed: 0 })
    expect(await effectsOf(eventId)).toEqual(['first', 'second'])
    const [event] = await admin.unsafe(`select dispatched_at, payload, tenant_id from public.outbox_events where id = '${eventId}'`)
    expect(event!.dispatched_at).not.toBeNull()
    expect(event!.payload).toEqual({ sale: 42 })
    expect(event!.tenant_id).toBe(TENANT)

    expect(await dispatcher.dispatchPending()).toEqual({ claimed: 0, acked: 0, failed: 0 })
    expect(await effectsOf(eventId)).toEqual(['first', 'second'])
  })

  it('an event with no subscribers is born dispatched and creates no deliveries', async () => {
    const { publisher, dispatcher } = setup({})
    const eventId = await publish(publisher)
    const [event] = await admin.unsafe(`select dispatched_at from public.outbox_events where id = '${eventId}'`)
    expect(event!.dispatched_at).not.toBeNull()
    expect((await admin.unsafe(`select 1 from public.outbox_deliveries where event_id = '${eventId}'`)).length).toBe(0)
    expect(await dispatcher.dispatchPending()).toEqual({ claimed: 0, acked: 0, failed: 0 })
  })

  it('after the first subscriber applied its effect, a failure of the second does not repeat the first', async () => {
    let secondAttempts = 0
    const { publisher, dispatcher } = setup({
      'test.first': effect('first'),
      'test.second': async (event, tx) => {
        secondAttempts++
        if (secondAttempts === 1) throw new Error('process died')
        await effect('second')(event, tx)
      }
    })
    const eventId = await publish(publisher)
    const t0 = new Date()

    expect(await dispatcher.dispatchPending({ now: t0 })).toEqual({ claimed: 2, acked: 1, failed: 1 })
    expect(await effectsOf(eventId)).toEqual(['first'])
    expect((await delivery(eventId, 'test.first')).acked_at).not.toBeNull()
    const failed = await delivery(eventId, 'test.second')
    expect(failed.acked_at).toBeNull()
    expect(failed.last_error).toBe('process died')
    expect(failed.attempts).toBe(1)
    const [pending] = await admin.unsafe(`select dispatched_at, attempts from public.outbox_events where id = '${eventId}'`)
    expect(pending!.dispatched_at).toBeNull()

    // Backoff: not due yet at the same instant, due an hour later.
    expect(await dispatcher.dispatchPending({ now: t0 })).toEqual({ claimed: 0, acked: 0, failed: 0 })
    const later = new Date(t0.getTime() + 3_600_000)
    expect(await dispatcher.dispatchPending({ now: later })).toEqual({ claimed: 1, acked: 1, failed: 0 })

    expect(await effectsOf(eventId)).toEqual(['first', 'second'])
    expect(secondAttempts).toBe(2)
    expect((await delivery(eventId, 'test.second')).attempts).toBe(2)
    const [done] = await admin.unsafe(`select dispatched_at from public.outbox_events where id = '${eventId}'`)
    expect(done!.dispatched_at).not.toBeNull()
  })

  it('a failing subscriber is retried without duplicating the others, and a failed effect leaves no trace', async () => {
    let failing = true
    const { publisher, dispatcher } = setup({
      'test.a': effect('a'),
      'test.b': async (event, tx) => {
        await effect('b')(event, tx) // the effect is written, then the handler fails: it must roll back
        if (failing) throw new Error('boom')
      },
      'test.c': effect('c')
    })
    const eventId = await publish(publisher)
    const t0 = new Date()

    expect(await dispatcher.dispatchPending({ now: t0 })).toEqual({ claimed: 3, acked: 2, failed: 1 })
    expect(await effectsOf(eventId)).toEqual(['a', 'c'])

    failing = false
    await dispatcher.dispatchPending({ now: new Date(t0.getTime() + 3_600_000) })
    expect(await effectsOf(eventId)).toEqual(['a', 'b', 'c'])
  })

  it('takes over a claim left by a dead worker only after the lease expires', async () => {
    const { publisher, dispatcher } = setup({ 'test.first': effect('first') })
    const eventId = await publish(publisher)
    const t0 = new Date()
    // The worker claimed the delivery (attempt 1) and died before delivering.
    await admin.unsafe(
      `update public.outbox_deliveries set claimed_at = '${t0.toISOString()}', attempts = 1 where event_id = '${eventId}'`
    )

    expect(await dispatcher.dispatchPending({ now: new Date(t0.getTime() + 60_000) })).toEqual({ claimed: 0, acked: 0, failed: 0 })
    expect(await dispatcher.dispatchPending({ now: new Date(t0.getTime() + 301_000) })).toEqual({ claimed: 1, acked: 1, failed: 0 })
    expect(await effectsOf(eventId)).toEqual(['first'])
    expect((await delivery(eventId, 'test.first')).attempts).toBe(2)
  })

  it('a rolled-back transaction publishes nothing', async () => {
    const { publisher, dispatcher } = setup({ 'test.first': effect('first') })
    await expect(
      uowA.run(ctx, async (tx) => {
        await publisher.publish(tx, { tenantId: TENANT, type: TYPE, payload: {} })
        throw new Error('business rule failed')
      })
    ).rejects.toThrow('business rule failed')

    expect((await admin.unsafe('select 1 from public.outbox_events')).length).toBe(0)
    expect((await admin.unsafe('select 1 from public.outbox_deliveries')).length).toBe(0)
    expect(await dispatcher.dispatchPending()).toEqual({ claimed: 0, acked: 0, failed: 0 })
  })

  it('two dispatchers running at once never deliver the same delivery twice', async () => {
    const slow = (subscriber: string): SubscriberHandler => async (event, tx) => {
      await new Promise(resolve => setTimeout(resolve, 5))
      await effect(subscriber)(event, tx)
    }
    const { registry, publisher } = setup({ 'test.first': slow('first'), 'test.second': slow('second') })
    const d1 = createOutboxDispatcher({ getClient: () => a.db, uow: uowA, registry })
    const d2 = createOutboxDispatcher({ getClient: () => b.db, uow: createUnitOfWork(() => b.db), registry })

    const ids: string[] = []
    for (let i = 0; i < 12; i++) ids.push(await publish(publisher, { i }))

    const [r1, r2] = await Promise.all([d1.dispatchPending({ batchSize: 3 }), d2.dispatchPending({ batchSize: 3 })])
    expect(r1.claimed + r2.claimed).toBe(24)
    expect(r1.acked + r2.acked).toBe(24)
    expect(r1.claimed).toBeGreaterThan(0)
    expect(r2.claimed).toBeGreaterThan(0)

    const rows = await admin.unsafe(`select event_id, subscriber, count(*)::int as n from public.${TABLE} group by 1, 2`)
    expect(rows.length).toBe(24)
    expect(rows.every(r => r.n === 1)).toBe(true)
    const [{ n: undispatched }] = await admin.unsafe('select count(*)::int as n from public.outbox_events where dispatched_at is null')
    expect(undispatched).toBe(0)
    expect(ids.length).toBe(12)
  })

  it('reports pending deliveries older than the threshold', async () => {
    const { publisher } = setup({ 'test.first': effect('first') })
    const fresh = await publish(publisher)
    const old = await publish(publisher)
    await admin.unsafe(`update public.outbox_deliveries set created_at = now() - interval '20 minutes' where event_id = '${old}'`)

    const alert = await outboxPendingAlert(a.db, 300)
    expect(alert.pendingCount).toBe(2)
    expect(alert.lateCount).toBe(1)
    expect(alert.oldestAgeSeconds).toBeGreaterThan(1100)

    await admin.unsafe(`update public.outbox_deliveries set acked_at = now() where event_id = '${old}'`)
    const after = await outboxPendingAlert(a.db, 300)
    expect(after).toEqual({ lateCount: 0, oldestAgeSeconds: null, pendingCount: 1 })
    expect(fresh).not.toBe(old)
  })

  it('has the sweep job scheduled and the vault-backed trigger is a no-op without secrets', async () => {
    const jobs = await admin.unsafe(`select schedule from cron.job where jobname = 'outbox-dispatch'`)
    expect(jobs.map(j => j.schedule)).toEqual(['* * * * *'])
    await expect(admin.unsafe('select public.outbox_trigger_dispatch()')).resolves.toBeDefined()
  })
})
