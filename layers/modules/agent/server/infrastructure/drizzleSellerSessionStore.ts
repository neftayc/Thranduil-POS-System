import { createHash } from 'node:crypto'

import { sql } from 'drizzle-orm'

import type { Db } from '../../../../core/server/shared/infrastructure/db/client'
import type { IdentificationRecord, SellerSessionRecord, SellerSessionStore } from '../application/sellerSessions'
import { getLockDb, inTenant, type TenantSource } from './agentDb'

// Seller identifications and sessions in the database (F8-T4, D18). Records hold only hashes and sealed tokens,
// as in the file store.
const CODE = /^[A-Z0-9]{7}$/
const keyHash = (key: string) => createHash('sha256').update(key).digest('hex')
const codeKey = (code: string) => code.replace('-', '')

export const makeDrizzleSellerSessionStore = (tenant: TenantSource, options: { db?: Db; lockDb?: Db } = {}): SellerSessionStore => {
  const run = <T>(fn: Parameters<typeof inTenant<T>>[1]) => inTenant(tenant, fn, options.db)
  return {
    getIdentification: id => run(async tx => (await tx.execute<{ data: IdentificationRecord }>(sql`
      select data from public.agent_identifications where tenant_id = public.current_tenant() and id = ${id}::uuid`))[0]?.data ?? null),
    findIdentificationByCode: async (code) => {
      if (!CODE.test(code)) return null
      return run(async tx => (await tx.execute<{ data: IdentificationRecord }>(sql`
        select data from public.agent_identifications where tenant_id = public.current_tenant() and user_code = ${code}
        order by updated_at desc limit 1`))[0]?.data ?? null)
    },
    saveIdentification: value => run(async (tx) => {
      await tx.execute(sql`
        insert into public.agent_identifications (tenant_id, id, user_code, data)
        values (public.current_tenant(), ${value.id}::uuid, ${codeKey(value.user_code)}, ${JSON.stringify(value)}::jsonb)
        on conflict (tenant_id, id) do update set data = excluded.data, user_code = excluded.user_code, updated_at = now()`)
    }),
    getSession: id => run(async tx => (await tx.execute<{ data: SellerSessionRecord }>(sql`
      select data from public.agent_seller_sessions where tenant_id = public.current_tenant() and id = ${id}::uuid`))[0]?.data ?? null),
    saveSession: value => run(async (tx) => {
      await tx.execute(sql`
        insert into public.agent_seller_sessions (tenant_id, id, data) values (public.current_tenant(), ${value.id}::uuid, ${JSON.stringify(value)}::jsonb)
        on conflict (tenant_id, id) do update set data = excluded.data, updated_at = now()`)
    }),
    listSessions: () => run(async tx => (await tx.execute<{ data: SellerSessionRecord }>(sql`
      select data from public.agent_seller_sessions where tenant_id = public.current_tenant()`)).map(r => r.data)),
    async exclusive(key, work, ifBusy) {
      const name = `seller:${await tenant()}:${key}`
      return (options.lockDb ?? getLockDb('sellers')).transaction(async (tx) => {
        if (ifBusy) {
          const [lock] = await tx.execute<{ ok: boolean }>(sql`select pg_try_advisory_xact_lock(hashtextextended(${name}, 0)) as ok`)
          return lock?.ok ? work() : ifBusy()
        }
        // A stuck holder must not leave the seller waiting forever.
        await tx.execute(sql`select set_config('lock_timeout', '15s', true)`)
        await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${name}, 0))`)
        return work()
      })
    },
    countFailures: (key, windowMs) => run(async tx => (await tx.execute<{ failures: number }>(sql`
      select failures from public.agent_identification_failures
      where tenant_id = public.current_tenant() and key_hash = ${keyHash(key)}
        and since > now() - ${windowMs} * interval '1 millisecond'`))[0]?.failures ?? 0),
    addFailure: (key, windowMs) => run(async (tx) => {
      const windowStart = sql`now() - ${windowMs} * interval '1 millisecond'`
      // Expired rows of other keys go away here; skip locked, so two failures never wait for each other.
      await tx.execute(sql`
        delete from public.agent_identification_failures where (tenant_id, key_hash) in (
          select tenant_id, key_hash from public.agent_identification_failures
          where tenant_id = public.current_tenant() and since <= ${windowStart} for update skip locked)`)
      await tx.execute(sql`
        insert into public.agent_identification_failures as f (tenant_id, key_hash)
        values (public.current_tenant(), ${keyHash(key)})
        on conflict (tenant_id, key_hash) do update set
          failures = case when f.since > ${windowStart} then f.failures + 1 else 1 end,
          since = case when f.since > ${windowStart} then f.since else now() end`)
    })
  }
}
