import { sql } from 'drizzle-orm'

import type { Db } from '../../../../core/server/shared/infrastructure/db/client'
import { AgentBusyError, type AgentStore, type Operation, type RequestRecord } from '../application/contracts'
import { getLockDb, inTenant, type TenantSource } from './agentDb'

// Agent store in the database (F8-T4, D18): same port as the file store, one row per record and business.

// Businesses whose exclusive section runs in this process (shared by every store instance, as the agent and the
// review desk build their own).
const busy = new Set<string>()

export const makeDrizzleAgentStore = (tenant: TenantSource, options: { db?: Db; lockDb?: Db } = {}): AgentStore => {
  const run = <T>(fn: Parameters<typeof inTenant<T>>[1]) => inTenant(tenant, fn, options.db)
  return {
    getRequest: id => run(async tx => (await tx.execute<{ data: RequestRecord }>(sql`
      select data from public.agent_requests where tenant_id = public.current_tenant() and id = ${id}::uuid`))[0]?.data ?? null),
    saveRequest: (id, value) => run(async (tx) => {
      await tx.execute(sql`
        insert into public.agent_requests (tenant_id, id, data) values (public.current_tenant(), ${id}::uuid, ${JSON.stringify(value)}::jsonb)
        on conflict (tenant_id, id) do update set data = excluded.data, updated_at = now()`)
    }),
    getOperation: id => run(async tx => (await tx.execute<{ data: Operation }>(sql`
      select data from public.agent_operations where tenant_id = public.current_tenant() and id = ${id}::uuid`))[0]?.data ?? null),
    saveOperation: value => run(async (tx) => {
      await tx.execute(sql`
        insert into public.agent_operations (tenant_id, id, data) values (public.current_tenant(), ${value.id}::uuid, ${JSON.stringify(value)}::jsonb)
        on conflict (tenant_id, id) do update set data = excluded.data, updated_at = now()`)
    }),
    listOperations: () => run(async tx => (await tx.execute<{ data: Operation }>(sql`
      select data from public.agent_operations where tenant_id = public.current_tenant()`)).map(r => r.data)),
    // One processor per business across instances: a transaction-scoped advisory lock on its own connection, held
    // while the work runs. Busy (not queued), as the file store. A create_sale left unsettled by an instance that
    // died keeps the agent busy until a person reconciles it, also as before.
    async exclusive(work) {
      const tenantId = await tenant()
      if (busy.has(tenantId)) throw new AgentBusyError()
      busy.add(tenantId)
      try {
        return await (options.lockDb ?? getLockDb()).transaction(async (tx) => {
          const [lock] = await tx.execute<{ ok: boolean }>(sql`select pg_try_advisory_xact_lock(hashtextextended(${`agent:${tenantId}`}, 0)) as ok`)
          if (!lock?.ok) throw new AgentBusyError()
          await tx.execute(sql`select set_config('app.tenant_id', ${tenantId}, true)`)
          const [unsettled] = await tx.execute<{ n: number }>(sql`
            select count(*)::int as n from public.agent_operations
            where tenant_id = ${tenantId}::uuid
              and case when data ? 'execution' and data->'execution' <> 'null'::jsonb
                       then coalesce((data->'execution'->>'settled')::boolean, false) = false
                       else data->>'state' = 'executing' end`)
          if (unsettled!.n > 0) throw new AgentBusyError()
          return work()
        })
      } finally {
        busy.delete(tenantId)
      }
    }
  }
}
