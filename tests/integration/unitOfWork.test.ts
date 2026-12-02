import { sql } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { createDb } from '../../layers/core/server/shared/infrastructure/db/client'
import { createUnitOfWork } from '../../layers/core/server/shared/infrastructure/unitOfWork'

// Runs against the local Supabase as app_backend (DATABASE_URL); skipped when it is not configured.
const url = process.env.DATABASE_URL

describe.skipIf(!url)('UnitOfWork', () => {
  const { db, close } = createDb(url ?? 'postgresql://unused@127.0.0.1:1/x', { max: 1 })
  const uow = createUnitOfWork(() => db)
  const ctx = { tenantId: '00000000-0000-0000-0000-000000000001', userId: '11111111-1111-1111-1111-111111111111' }

  // One connection (max: 1) keeps the session-level temp table alive across statements.
  beforeAll(async () => {
    await db.execute(sql`create temp table uow_probe (id int primary key, label text not null)`)
  })
  afterAll(async () => {
    await close()
  })

  const count = async () => {
    const rows = await db.execute<{ n: number }>(sql`select count(*)::int as n from uow_probe`)
    return rows[0]!.n
  }

  // F2-T7: through the UnitOfWork (app_backend + set_config) a member sees only the business it was given.
  // Uses the two-business seed (supabase/seed.sql).
  it('only sees the business it was given', async () => {
    const tenantsSeen = (tenantId: string, userId: string) =>
      uow.run({ tenantId, userId }, async (tx) =>
        (await tx.execute<{ tenant_id: string }>(sql`select distinct tenant_id from public.products`)).map((r) => r.tenant_id)
      )
    const [A, B] = ['00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002']
    expect(await tenantsSeen(A, '00000001-0000-4000-8000-000000000001')).toEqual([A])
    expect(await tenantsSeen(B, '00000004-0000-4000-8000-000000000004')).toEqual([B])
  })

  it('commits both rows when the work succeeds', async () => {
    await uow.run(ctx, async (tx) => {
      await tx.execute(sql`insert into uow_probe values (1, 'a')`)
      await tx.execute(sql`insert into uow_probe values (2, 'b')`)
    })
    expect(await count()).toBe(2)
    await db.execute(sql`delete from uow_probe`)
  })

  it('leaves no row when the work fails halfway', async () => {
    await expect(
      uow.run(ctx, async (tx) => {
        await tx.execute(sql`insert into uow_probe values (10, 'a')`)
        await tx.execute(sql`insert into uow_probe values (11, 'b')`)
        throw new Error('boom')
      })
    ).rejects.toThrow('boom')
    expect(await count()).toBe(0)
  })

  it('rolls back on a database error as well', async () => {
    await expect(
      uow.run(ctx, async (tx) => {
        await tx.execute(sql`insert into uow_probe values (20, 'a')`)
        await tx.execute(sql`insert into uow_probe values (20, 'duplicate key')`)
      })
    ).rejects.toThrow()
    expect(await count()).toBe(0)
  })

  it('exposes app.tenant_id and app.user_id inside the transaction only', async () => {
    const inside = await uow.run(ctx, async (tx) => {
      const rows = await tx.execute<{ tenant: string; user: string }>(
        sql`select current_setting('app.tenant_id', true) as tenant, current_setting('app.user_id', true) as "user"`
      )
      return rows[0]!
    })
    expect(inside).toEqual({ tenant: ctx.tenantId, user: ctx.userId })

    const outside = await db.execute<{ tenant: string | null; user: string | null }>(
      sql`select nullif(current_setting('app.tenant_id', true), '') as tenant, nullif(current_setting('app.user_id', true), '') as "user"`
    )
    expect(outside[0]).toEqual({ tenant: null, user: null })
  })
})
