import postgres from 'postgres'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { createDb } from '../../layers/core/server/shared/infrastructure/db/client'
import { createUnitOfWork } from '../../layers/core/server/shared/infrastructure/unitOfWork'
import { sql } from 'drizzle-orm'

// Needs the local Supabase: DATABASE_URL (app_backend) for the role under test and an owner connection to create
// the probe table. Skipped when DATABASE_URL is not set.
const url = process.env.DATABASE_URL
const adminUrl = process.env.DATABASE_ADMIN_URL ?? 'postgresql://postgres:postgres@127.0.0.1:54322/postgres'
const TABLE = 'zz_app_backend_rls_probe'

describe.skipIf(!url)('app_backend and RLS', () => {
  const admin = postgres(adminUrl, { max: 1, prepare: false })
  const { db, close } = createDb(url ?? 'postgresql://unused@127.0.0.1:1/x', { max: 1 })
  const uow = createUnitOfWork(() => db)

  beforeAll(async () => {
    await admin.unsafe(`drop table if exists public.${TABLE}`)
    await admin.unsafe(`create table public.${TABLE} (id int primary key, tenant text not null)`)
    await admin.unsafe(`insert into public.${TABLE} values (1, 'tenant-a'), (2, 'tenant-b')`)
    await admin.unsafe(`alter table public.${TABLE} enable row level security`)
    await admin.unsafe(`grant select, insert, update, delete on public.${TABLE} to app_backend`)
    // Restrictive test policy: a row is visible only for the tenant set in the transaction.
    await admin.unsafe(
      `create policy probe_tenant on public.${TABLE} for all to app_backend
         using (tenant = current_setting('app.tenant_id', true))
         with check (tenant = current_setting('app.tenant_id', true))`
    )
  })

  afterAll(async () => {
    await admin.unsafe(`drop table if exists public.${TABLE}`)
    await admin.end({ timeout: 5 })
    await close()
  })

  it('has no BYPASSRLS, no superuser and does not own the table', async () => {
    const [role] = await admin.unsafe(
      `select rolbypassrls, rolsuper, rolinherit from pg_roles where rolname = 'app_backend'`
    )
    expect(role).toEqual({ rolbypassrls: false, rolsuper: false, rolinherit: false })
    const [owner] = await admin.unsafe(`select pg_get_userbyid(relowner) as owner from pg_class where relname = '${TABLE}'`)
    expect(owner!.owner).not.toBe('app_backend')
  })

  it('connects as app_backend', async () => {
    const rows = await db.execute<{ u: string }>(sql`select current_user as u`)
    expect(rows[0]!.u).toBe('app_backend')
  })

  it('cannot read the row the policy excludes', async () => {
    const visible = await uow.run({ tenantId: 'tenant-a', userId: 'u' }, async (tx) =>
      tx.execute<{ id: number }>(sql.raw(`select id from public.${TABLE} order by id`))
    )
    expect(visible.map(r => r.id)).toEqual([1])
  })

  it('sees nothing without a tenant in the transaction', async () => {
    const rows = await db.execute(sql.raw(`select id from public.${TABLE}`))
    expect(rows.length).toBe(0)
  })

  it('cannot write a row for another tenant', async () => {
    await expect(
      uow.run({ tenantId: 'tenant-a', userId: 'u' }, async (tx) => {
        await tx.execute(sql.raw(`insert into public.${TABLE} values (3, 'tenant-b')`))
      })
    ).rejects.toThrow()
  })

  it('cannot reach the legacy import tables', async () => {
    await expect(db.execute(sql.raw('select 1 from public.stg_productos_import limit 1'))).rejects.toThrow()
  })
})
