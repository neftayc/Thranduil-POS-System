import { sql } from 'drizzle-orm'

import type { Db } from '../../../../core/server/shared/infrastructure/db/client'
import type { IdentificationRecord, SellerSessionRecord, SellerSessionStore } from '../application/sellerSessions'
import { inTenant, type TenantSource } from './agentDb'

// Seller identifications and sessions in the database (F8-T4, D18). Records hold only hashes and sealed tokens,
// as in the file store.
const CODE = /^[A-Z0-9]{7}$/
const codeKey = (code: string) => code.replace('-', '')

export const makeDrizzleSellerSessionStore = (tenant: TenantSource, options: { db?: Db } = {}): SellerSessionStore => {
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
      select data from public.agent_seller_sessions where tenant_id = public.current_tenant()`)).map(r => r.data))
  }
}
