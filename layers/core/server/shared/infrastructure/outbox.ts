import { createHash, timingSafeEqual } from 'node:crypto'

import { sql } from 'drizzle-orm'

import { getDb, type Db } from './db/client'
import { unitOfWork, type Tx, type UnitOfWork } from './unitOfWork'

// Transactional outbox (D23, architecture 8.3).
// - The publisher writes the event and one delivery row per registered subscriber inside the caller's transaction.
// - The dispatcher claims pending deliveries atomically, runs each handler in its own transaction that also records
//   the acknowledgement, and retries failures with backoff. A delivery already acknowledged is never run again.
// - Handlers are still expected to be idempotent: an effect outside Postgres (an HTTP call) can repeat if the process
//   dies after the effect and before the acknowledgement commits. Effects written through `tx` cannot.

export type OutboxEvent = {
  id: string
  tenantId: string
  type: string
  payload: unknown
  createdAt: Date
}

/** Runs inside the transaction that acknowledges the delivery: its writes and the acknowledgement commit together. */
export type SubscriberHandler = (event: OutboxEvent, tx: Tx) => Promise<void>

export type SubscriberRegistry = {
  /** `moduleId`: the subscriber belongs to an optional module and only receives events of businesses that have it on. */
  subscribe: (type: string, subscriberId: string, handler: SubscriberHandler, moduleId?: string) => void
  subscribersFor: (type: string) => { id: string; moduleId?: string }[]
  handlerFor: (type: string, subscriberId: string) => SubscriberHandler | undefined
}

export const createSubscriberRegistry = (): SubscriberRegistry => {
  const byType = new Map<string, Map<string, { handler: SubscriberHandler; moduleId?: string }>>()
  return {
    subscribe: (type, subscriberId, handler, moduleId) => {
      const subscribers = byType.get(type) ?? new Map<string, { handler: SubscriberHandler; moduleId?: string }>()
      if (subscribers.has(subscriberId)) throw new Error(`Subscriber ${subscriberId} already registered for ${type}`)
      subscribers.set(subscriberId, { handler, moduleId })
      byType.set(type, subscribers)
    },
    subscribersFor: type => [...(byType.get(type)?.entries() ?? [])].map(([id, s]) => ({ id, moduleId: s.moduleId })),
    handlerFor: (type, subscriberId) => byType.get(type)?.get(subscriberId)?.handler
  }
}

/** Production registry. Empty in Phase 1: the modules register their subscribers from Phase 8. */
export const subscriberRegistry: SubscriberRegistry = createSubscriberRegistry()

export type PublishInput = { tenantId: string; type: string; payload?: unknown }

export type EventPublisher = {
  /** Writes the event (and its deliveries) in `tx`. Nothing is visible, or delivered, unless `tx` commits. */
  publish: (tx: Tx, input: PublishInput) => Promise<string>
}

// Transactions that published an event with subscribers, so the caller can trigger a dispatch after the commit.
const publishedIn = new WeakSet<object>()
export const hasPublished = (tx: Tx): boolean => publishedIn.has(tx)

export const createEventPublisher = (registry: SubscriberRegistry): EventPublisher => ({
  publish: async (tx, { tenantId, type, payload }) => {
    const registered = registry.subscribersFor(type)
    // Subscribers of an optional module only get the event when the business has the module on (F8-T1).
    const moduleIds = [...new Set(registered.flatMap(s => (s.moduleId ? [s.moduleId] : [])))]
    const active = moduleIds.length === 0
      ? new Set<string>()
      : new Set((await tx.execute<{ module_id: string }>(sql`
          select module_id from public.tenant_modules
          where tenant_id = ${tenantId}::uuid and enabled and module_id in ${sql`(${sql.join(moduleIds.map(m => sql`${m}`), sql`, `)})`}`))
          .map(r => r.module_id))
    const subscribers = registered.filter(s => !s.moduleId || active.has(s.moduleId)).map(s => s.id)
    // With nobody subscribed the event is born dispatched, so it never counts as pending.
    const rows = await tx.execute<{ id: string }>(sql`
      insert into public.outbox_events (tenant_id, type, payload, dispatched_at)
      values (${tenantId}::uuid, ${type}, ${JSON.stringify(payload ?? {})}::jsonb,
              ${subscribers.length === 0 ? sql`now()` : sql`null`})
      returning id`)
    const id = rows[0]!.id
    if (subscribers.length > 0) {
      const values = sql.join(subscribers.map(subscriberId => sql`(${id}::uuid, ${subscriberId})`), sql`, `)
      await tx.execute(sql`
        insert into public.outbox_deliveries (event_id, subscriber_id) values ${values}
        on conflict (event_id, subscriber_id) do nothing`)
      publishedIn.add(tx)
    }
    return id
  }
})

export const eventPublisher: EventPublisher = createEventPublisher(subscriberRegistry)

// ---------------------------------------------------------------------------------------------------------------
// Dispatcher

export type DispatchResult = { claimed: number; acked: number; failed: number }

export type DispatchOptions = {
  /** Deliveries claimed per round. */
  batchSize?: number
  /** Stop after this many rounds in one call (the next sweep continues). */
  maxRounds?: number
  /** Clock for claims and backoff; tests pass a fixed instant. */
  now?: Date
}

type ClaimedRow = {
  event_id: string
  subscriber_id: string
  type: string
  tenant_id: string
  payload: unknown
  created_at: string | Date
}

const SYSTEM_USER_ID = '00000000-0000-0000-0000-000000000000'
const MAX_ERROR_LENGTH = 500

export type DispatcherDeps = {
  getClient?: () => Db
  uow?: UnitOfWork
  registry?: SubscriberRegistry
  /** Seconds before the claim of a dead worker may be taken over. */
  leaseSeconds?: number
}

export const createOutboxDispatcher = (deps: DispatcherDeps = {}) => {
  const getClient = deps.getClient ?? getDb
  const uow = deps.uow ?? unitOfWork
  const registry = deps.registry ?? subscriberRegistry
  const leaseSeconds = deps.leaseSeconds ?? 300

  const claim = async (limit: number, now: Date): Promise<ClaimedRow[]> => {
    const at = now.toISOString()
    // FOR UPDATE SKIP LOCKED: concurrent dispatchers never pick the same row. A claim older than the lease is
    // taken over (the worker that held it died or stalled).
    const rows = await getClient().execute<ClaimedRow>(sql`
      with picked as (
        select event_id, subscriber_id
        from public.outbox_deliveries
        where acked_at is null
          and next_attempt_at <= ${at}::timestamptz
          and (claimed_at is null or claimed_at < ${at}::timestamptz - make_interval(secs => ${leaseSeconds}))
        order by created_at, event_id, subscriber_id
        limit ${limit}
        for update skip locked
      ), claimed as (
        update public.outbox_deliveries d
        set claimed_at = ${at}::timestamptz, attempts = d.attempts + 1
        from picked p
        where d.event_id = p.event_id and d.subscriber_id = p.subscriber_id
        returning d.event_id, d.subscriber_id
      )
      select c.event_id, c.subscriber_id, e.type, e.tenant_id, e.payload, e.created_at
      from claimed c join public.outbox_events e on e.id = c.event_id`)
    return [...rows]
  }

  // Effect + acknowledgement in one transaction. The event row is locked first so that two deliveries of the same
  // event acknowledged at once cannot both miss the other's acknowledgement and leave the event undispatched.
  const deliver = async (row: ClaimedRow): Promise<void> => {
    const event: OutboxEvent = {
      id: row.event_id,
      tenantId: row.tenant_id,
      type: row.type,
      payload: row.payload,
      createdAt: new Date(row.created_at)
    }
    const handler = registry.handlerFor(row.type, row.subscriber_id)
    if (!handler) throw new Error(`No handler registered for ${row.subscriber_id} on ${row.type}`)
    await uow.run({ tenantId: row.tenant_id, userId: SYSTEM_USER_ID }, async (tx) => {
      await handler(event, tx)
      await tx.execute(sql`select 1 from public.outbox_events where id = ${row.event_id}::uuid for update`)
      const acked = await tx.execute(sql`
        update public.outbox_deliveries
        set acked_at = now(), claimed_at = null, last_error = null
        where event_id = ${row.event_id}::uuid and subscriber_id = ${row.subscriber_id} and acked_at is null
        returning 1`)
      // Somebody else acknowledged it first (lease taken over): roll back this attempt's effect.
      if (acked.length === 0) throw new Error('Delivery already acknowledged by another worker')
      await tx.execute(sql`
        update public.outbox_events
        set dispatched_at = now()
        where id = ${row.event_id}::uuid and dispatched_at is null
          and not exists (
            select 1 from public.outbox_deliveries where event_id = ${row.event_id}::uuid and acked_at is null)`)
    })
  }

  const recordFailure = async (row: ClaimedRow, err: unknown, now: Date): Promise<void> => {
    const message = (err instanceof Error ? err.message : String(err)).slice(0, MAX_ERROR_LENGTH)
    const at = now.toISOString()
    const client = getClient()
    // Backoff: 30 s, 60 s, 2 min ... capped at 1 h.
    await client.execute(sql`
      update public.outbox_deliveries
      set last_error = ${message}, claimed_at = null,
          next_attempt_at = ${at}::timestamptz + make_interval(secs => least(30 * power(2, greatest(attempts - 1, 0)), 3600))
      where event_id = ${row.event_id}::uuid and subscriber_id = ${row.subscriber_id} and acked_at is null`)
    await client.execute(sql`
      update public.outbox_events set attempts = attempts + 1, last_error = ${message}
      where id = ${row.event_id}::uuid`)
  }

  /** Claims and delivers pending deliveries until none are due (or `maxRounds` is reached). */
  const dispatchPending = async (options: DispatchOptions = {}): Promise<DispatchResult> => {
    const batchSize = options.batchSize ?? 20
    const maxRounds = options.maxRounds ?? 10
    const now = options.now ?? new Date()
    const result: DispatchResult = { claimed: 0, acked: 0, failed: 0 }
    for (let round = 0; round < maxRounds; round++) {
      const rows = await claim(batchSize, now)
      if (rows.length === 0) break
      result.claimed += rows.length
      for (const row of rows) {
        try {
          await deliver(row)
          result.acked++
        } catch (err) {
          result.failed++
          await recordFailure(row, err, now).catch(logErr => console.error('[outbox] could not record failure', logErr))
        }
      }
    }
    return result
  }

  return { dispatchPending }
}

/** Default dispatcher over the shared client and the production registry. */
export const dispatchPending = (options?: DispatchOptions): Promise<DispatchResult> =>
  createOutboxDispatcher().dispatchPending(options)

/** Fire-and-forget dispatch right after a commit; the pg_cron sweep is the safety net if this never runs. */
export const dispatchAfterCommit = (
  event: object,
  dispatch: () => Promise<unknown> = dispatchPending
): void => {
  const run = dispatch().catch(err => console.error('[outbox] dispatch failed', err))
  // Nitro adds `waitUntil` to the h3 event at runtime; without it (tests, other hosts) the promise just runs.
  ;(event as { waitUntil?: (promise: Promise<unknown>) => void }).waitUntil?.(run)
}

// ---------------------------------------------------------------------------------------------------------------
// Alert

/** Proposed alert threshold: five minutes (the sweep runs every minute). */
export const OUTBOX_ALERT_THRESHOLD_SECONDS = 300

export type OutboxAlert = { lateCount: number; oldestAgeSeconds: number | null; pendingCount: number }

/** Pending deliveries older than the threshold. Anything above zero late deliveries should page someone. */
export const outboxPendingAlert = async (
  client: Db = getDb(),
  thresholdSeconds: number = OUTBOX_ALERT_THRESHOLD_SECONDS
): Promise<OutboxAlert> => {
  const rows = await client.execute<{ late_count: string; oldest_age_s: string | null; pending_count: string }>(sql`
    select late_count, extract(epoch from oldest_age) as oldest_age_s, pending_count
    from public.outbox_pending_alert(make_interval(secs => ${thresholdSeconds}))`)
  const row = rows[0]!
  return {
    lateCount: Number(row.late_count),
    oldestAgeSeconds: row.oldest_age_s === null ? null : Number(row.oldest_age_s),
    pendingCount: Number(row.pending_count)
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Dispatch endpoint secret

/** Constant-time check of the shared secret. An unset or empty secret never authorises anything. */
export const isValidDispatchSecret = (provided: string | undefined | null, expected: string | undefined | null): boolean => {
  if (!provided || !expected) return false
  // Hashing equalises the lengths so timingSafeEqual can compare them without leaking the expected length.
  const a = createHash('sha256').update(provided).digest()
  const b = createHash('sha256').update(expected).digest()
  return timingSafeEqual(a, b)
}
