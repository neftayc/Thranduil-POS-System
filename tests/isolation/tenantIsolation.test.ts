import postgres from 'postgres'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

// F2-T8: isolation between businesses on the two-business seed (supabase/seed.sql), through both data paths:
// PostgREST (role authenticated + JWT claims) and the backend (role app_backend + set_config). Every case runs in a
// rolled-back transaction. Tables come from the catalog, so a new business table is covered without editing this file.
const adminUrl = process.env.DATABASE_ADMIN_URL ?? 'postgresql://postgres:postgres@127.0.0.1:54322/postgres'
const A = '00000000-0000-0000-0000-000000000001'
const B = '00000000-0000-0000-0000-000000000002'
const OWNER_A = '00000001-0000-4000-8000-000000000001'
const OWNER_B = '00000004-0000-4000-8000-000000000004'
const MULTI ='00000006-0000-4000-8000-000000000006' // manager in A, cashier in B

// Tables with tenant_id that are not guarded on purpose: platform tables have their own policies, and the outbox is
// internal (no API grants) and swept across businesses by the dispatcher.
const UNGUARDED = ['tenants', 'memberships', 'membership_permissions', 'session_tenants', 'tenant_settings',
  'tenant_modules', 'locations', 'outbox_events']

type Sql = postgres.TransactionSql
type Path = 'jwt' | 'backend'

describe.skipIf(!process.env.DATABASE_URL)('isolation between businesses', () => {
  const admin = postgres(adminUrl, { max: 1, prepare: false })
  let tables: string[] = []

  beforeAll(async () => {
    const rows = await admin<{ name: string }[]>`
      select c.relname as name from pg_class c
      join pg_attribute a on a.attrelid = c.oid and a.attname = 'tenant_id'
      where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and c.relname <> all (${UNGUARDED})
      order by 1`
    tables = rows.map((r) => r.name)
    const [seed] = await admin`select count(*)::int as n from public.products where tenant_id = ${B}`
    if (!seed!.n) throw new Error('Falta el seed de dos negocios: ejecuta `supabase db reset --local`')
  })
  afterAll(() => admin.end({ timeout: 5 }))

  const inTx = (fn: (tx: Sql) => Promise<void>) =>
    admin
      .begin(async (tx) => {
        // Lets this connection switch to app_backend; rolled back with the rest of the transaction.
        await tx`grant app_backend to postgres`
        await fn(tx)
        throw new Error('rollback')
      })
      .catch((err: Error) => {
        if (err.message !== 'rollback') throw err
      })

  // Acts as `user` with `tenant` selected. Seed users have an Auth session whose id is their user id.
  const actAs = async (tx: Sql, path: Path, user: string, tenant: string | null, session = user) => {
    await tx`reset role`
    await tx`select set_config('app.tenant_id', '', true), set_config('app.user_id', '', true),
                    set_config('request.jwt.claims', '', true)`
    if (path === 'jwt') {
      const claims = { sub: user, role: 'authenticated', session_id: session, ...(tenant && { tenant_id: tenant }) }
      await tx`select set_config('request.jwt.claims', ${JSON.stringify(claims)}, true)`
      await tx`set local role authenticated`
    } else {
      await tx`select set_config('app.tenant_id', ${tenant ?? ''}, true), set_config('app.user_id', ${user}, true)`
      await tx`set local role app_backend`
    }
  }

  const count = async (tx: Sql, table: string, tenant?: string) => {
    const [row] = tenant
      ? await tx`select count(*)::int as n from ${tx('public.' + table)} where tenant_id = ${tenant}`
      : await tx`select count(*)::int as n from ${tx('public.' + table)}`
    return row!.n as number
  }

  it('every business table has tenant_guard (new tables included)', async () => {
    const missing = await admin`
      select c.relname from pg_class c
      join pg_attribute a on a.attrelid = c.oid and a.attname = 'tenant_id'
      where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and c.relname <> all (${UNGUARDED})
        and not exists (select 1 from pg_policies p
                        where p.schemaname = 'public' and p.tablename = c.relname and p.policyname = 'tenant_guard'
                          and p.permissive = 'RESTRICTIVE')`
    expect(missing).toEqual([])
    expect(tables.length).toBeGreaterThan(30)
  })

  for (const path of ['jwt', 'backend'] as const) {
    it(`${path}: a user of A neither reads, updates nor deletes rows of B`, () =>
      inTx(async (tx) => {
        await actAs(tx, path, OWNER_A, A)
        expect(await count(tx, 'products')).toBe(30) // A's own rows are visible
        for (const table of tables) {
          await tx`savepoint s`
          try {
            expect({ table, rows: await count(tx, table, B) }).toEqual({ table, rows: 0 })
            const updated = await tx`update ${tx('public.' + table)} set tenant_id = tenant_id where tenant_id = ${B}`
            const deleted = await tx`delete from ${tx('public.' + table)} where tenant_id = ${B}`
            expect({ table, updated: updated.count, deleted: deleted.count }).toEqual({ table, updated: 0, deleted: 0 })
          } catch (err) {
            // Tables without privileges for this role (school tables are service-role only) are not readable at all.
            if (!/permission denied/.test(String((err as Error).message))) throw err
          }
          await tx`rollback to savepoint s`
        }
      }))

    it(`${path}: a user of A cannot insert rows into B`, () =>
      inTx(async (tx) => {
        await actAs(tx, path, OWNER_A, A)
        await expect(tx`insert into public.customers (tenant_id, name) values (${B}, 'intruso')`)
          .rejects.toThrow(/row-level security/)
      }))

    it(`${path}: without a business nothing is visible`, () =>
      inTx(async (tx) => {
        await actAs(tx, path, OWNER_A, null)
        for (const table of ['products', 'sales', 'customers', 'stock_movements']) {
          expect({ table, rows: await count(tx, table) }).toEqual({ table, rows: 0 })
        }
      }))
  }

  it('a cross-business reference fails even as postgres (composite FK)', () =>
    inTx(async (tx) => {
      await expect(tx`
        insert into public.sale_items (tenant_id, sale_id, product_id, qty, price_unit, total)
        select s.tenant_id, s.id, p.id, 1, 1, 1 from public.sales s, public.products p
        where s.tenant_id = ${A} and p.tenant_id = ${B} limit 1`).rejects.toThrow(/sale_items_product_id_fkey/)
    }))

  it('a sale of A cannot be attributed to a member of B only', () =>
    inTx(async (tx) => {
      await actAs(tx, 'jwt', OWNER_A, A)
      const [p] = await tx`select id from public.products where sku = 'SEED-001'`
      const items = tx.json([{ product_id: p!.id, qty: 1, unit_name: 'unidad' }])
      await tx`savepoint s`
      await expect(tx`select public.create_sale(null, 'efectivo', ${items}, ${OWNER_B})`)
        .rejects.toThrow(/Vendedor no valido/)
      await tx`rollback to savepoint s`
      const [ok] = await tx`select public.create_sale(null, 'efectivo', ${items}, ${MULTI}) as id`
      expect(ok!.id).toBeTruthy() // MULTI is a member of A
    }))

  it('two terminals of one person keep their own business; old tokens and suspensions lose access', () =>
    inTx(async (tx) => {
      const [t1, t2] = ['0000000a-0000-4000-8000-0000000000a1', '0000000a-0000-4000-8000-0000000000a2']
      await tx`insert into auth.sessions (id, user_id) values (${t1}, ${MULTI}), (${t2}, ${MULTI})`
      await tx`insert into public.session_tenants (session_id, user_id, tenant_id) values (${t1}, ${MULTI}, ${A})`
      await tx`insert into public.session_tenants (session_id, user_id, tenant_id) values (${t2}, ${MULTI}, ${B})`

      await actAs(tx, 'jwt', MULTI, A, t1)
      expect(await count(tx, 'products')).toBe(30)
      await actAs(tx, 'jwt', MULTI, B, t2)
      expect(await count(tx, 'products')).toBe(3)

      // Terminal 1 switches to B: its token issued for A stops working; terminal 2 is unaffected.
      await tx`reset role`
      await tx`update public.session_tenants set tenant_id = ${B} where session_id = ${t1}`
      await actAs(tx, 'jwt', MULTI, A, t1)
      expect(await count(tx, 'products')).toBe(0)
      await actAs(tx, 'jwt', MULTI, B, t2)
      expect(await count(tx, 'products')).toBe(3)

      // A pending selection (several memberships, no row) sees nothing.
      await tx`reset role`
      await tx`delete from public.session_tenants where session_id = ${t2}`
      await actAs(tx, 'jwt', MULTI, B, t2)
      expect(await count(tx, 'products')).toBe(0)

      // Suspended membership, then suspended business: both paths lose access.
      for (const suspend of [
        () => tx`update public.memberships set active = false where tenant_id = ${B} and user_id = ${MULTI}`,
        () => tx`update public.tenants set status = 'suspended' where id = ${B}`
      ]) {
        await tx`reset role`
        await tx`savepoint s`
        await suspend()
        await actAs(tx, 'jwt', MULTI, B, t1)
        expect(await count(tx, 'products')).toBe(0)
        await actAs(tx, 'backend', MULTI, B)
        expect(await count(tx, 'products')).toBe(0)
        await tx`reset role`
        await tx`rollback to savepoint s`
      }
    }))

  it('anon reads no table of public', () =>
    inTx(async (tx) => {
      await tx`set local role anon`
      for (const table of [...tables, 'profiles', 'tenants', 'memberships']) {
        await tx`savepoint s`
        await expect(count(tx, table)).rejects.toThrow(/permission denied/)
        await tx`rollback to savepoint s`
      }
    }))
})
