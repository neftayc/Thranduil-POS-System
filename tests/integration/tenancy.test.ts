import postgres from 'postgres'
import { afterAll, describe, expect, it } from 'vitest'

// F2-T2: tenant selection, token hook and tenant functions. Needs the local Supabase (owner connection);
// skipped without DATABASE_URL, like the other database tests. Every case runs in a rolled-back transaction.
const adminUrl = process.env.DATABASE_ADMIN_URL ?? 'postgresql://postgres:postgres@127.0.0.1:54322/postgres'
const T1 = '00000000-0000-0000-0000-000000000001'
const T2 = '00000000-0000-0000-0000-0000000000b2'
const USER = '0000000f-0000-4000-8000-00000000000f'
const S1 = '0000000f-0000-4000-8000-0000000000a1'
const S2 = '0000000f-0000-4000-8000-0000000000a2'

type Sql = postgres.TransactionSql

describe.skipIf(!process.env.DATABASE_URL)('tenancy functions', () => {
  const admin = postgres(adminUrl, { max: 1, prepare: false })
  afterAll(() => admin.end({ timeout: 5 }))

  // Runs fn in a transaction that is always rolled back, with one user and two sessions.
  const inTx = (fn: (tx: Sql) => Promise<void>) =>
    admin
      .begin(async (tx) => {
        await tx`insert into auth.users (id, email) values (${USER}, 'tenancy@test.local')`
        await tx`insert into auth.sessions (id, user_id) values (${S1}, ${USER}), (${S2}, ${USER})`
        await tx`insert into public.memberships (tenant_id, user_id, role) values (${T1}, ${USER}, 'manager')`
        await fn(tx)
        throw new Error('rollback')
      })
      .catch((err: Error) => {
        if (err.message !== 'rollback') throw err
      })

  const addSecondTenant = (tx: Sql) => tx`
    with t as (insert into public.tenants (id, slug, name, business_type) values (${T2}, 'b', 'B', 'ferreteria'))
    insert into public.memberships (tenant_id, user_id, role) values (${T2}, ${USER}, 'cashier')`

  const hookClaims = async (tx: Sql, session: string) => {
    const event = { user_id: USER, claims: { sub: USER, role: 'authenticated', session_id: session, tenant_id: 'stale' } }
    const [row] = await tx`select public.custom_access_token_hook(${tx.json(event)}) as r`
    return (row!.r as { claims: Record<string, unknown> }).claims
  }

  // Simulates a PostgREST request: role authenticated with the given JWT claims.
  const asJwt = async <T>(tx: Sql, claims: Record<string, unknown>, query: (tx: Sql) => Promise<T>) => {
    await tx`select set_config('request.jwt.claims', ${JSON.stringify({ role: 'authenticated', ...claims })}, true)`
    await tx`set local role authenticated`
    const result = await query(tx)
    await tx`reset role`
    return result
  }

  const roleViaJwt = (tx: Sql, session: string, tenant: string | null) =>
    asJwt(tx, { sub: USER, session_id: session, ...(tenant && { tenant_id: tenant }) }, async (q) => {
      const [row] = await q`select public.tenant_role() as role`
      return row!.role as string | null
    })

  it('selects the only active membership and emits it in the token', () =>
    inTx(async (tx) => {
      expect(await hookClaims(tx, S1)).toMatchObject({ tenant_id: T1, tenant_role: 'manager' })
      expect(await roleViaJwt(tx, S1, T1)).toBe('manager')
    }))

  it('with several memberships waits for a choice, then keeps it per session', () =>
    inTx(async (tx) => {
      await addSecondTenant(tx)
      const pending = await hookClaims(tx, S1)
      expect(pending.tenant_id).toBeUndefined()
      expect(pending.tenant_role).toBeUndefined()
      expect(await roleViaJwt(tx, S1, null)).toBeNull()

      // The session chooses B through PostgREST; the other session stays pending.
      await asJwt(tx, { sub: USER, session_id: S1 }, (q) =>
        q`insert into public.session_tenants (session_id, user_id, tenant_id) values (${S1}, ${USER}, ${T2})`)
      expect(await hookClaims(tx, S1)).toMatchObject({ tenant_id: T2, tenant_role: 'cashier' })
      expect(await roleViaJwt(tx, S1, T2)).toBe('cashier')
      expect(await roleViaJwt(tx, S1, T1)).toBeNull() // token from before the switch
      expect(await roleViaJwt(tx, S2, T2)).toBeNull()
    }))

  it('rejects a selection of another session or without membership', () =>
    inTx(async (tx) => {
      await addSecondTenant(tx)
      await tx`delete from public.memberships where tenant_id = ${T2}`
      await tx`savepoint s`
      await expect(
        asJwt(tx, { sub: USER, session_id: S1 }, (q) =>
          q`insert into public.session_tenants (session_id, user_id, tenant_id) values (${S1}, ${USER}, ${T2})`)
      ).rejects.toThrow()
      await tx`rollback to savepoint s`
      await expect(
        asJwt(tx, { sub: USER, session_id: S1 }, (q) =>
          q`insert into public.session_tenants (session_id, user_id, tenant_id) values (${S2}, ${USER}, ${T1})`)
      ).rejects.toThrow(/row-level security/)
      await tx`rollback to savepoint s`
    }))

  it('a suspended membership or business loses access at once', () =>
    inTx(async (tx) => {
      await tx`update public.memberships set active = false where user_id = ${USER}`
      expect(await roleViaJwt(tx, S1, T1)).toBeNull()
      expect((await hookClaims(tx, S1)).tenant_id).toBeUndefined()
      await tx`update public.memberships set active = true where user_id = ${USER}`
      await tx`update public.tenants set status = 'suspended' where id = ${T1}`
      expect(await roleViaJwt(tx, S1, T1)).toBeNull()
    }))

  it('the backend path uses set_config and the active membership', () =>
    inTx(async (tx) => {
      await tx`select set_config('app.tenant_id', ${T1}, true), set_config('app.user_id', ${USER}, true)`
      const [row] = await tx`select public.tenant_role() as role, public.current_app_user() as uid`
      expect(row).toMatchObject({ role: 'manager', uid: USER })
    }))

  it('tenant_for_insert falls back to the single business only without a tenant in the session', () =>
    inTx(async (tx) => {
      const [fallback] = await tx`select public.tenant_for_insert() as t`
      expect(fallback!.t).toBe(T1)
      await tx`select set_config('app.tenant_id', ${T2}, true)`
      const [explicit] = await tx`select public.tenant_for_insert() as t`
      expect(explicit!.t).toBe(T2)
    }))

  it('platform tables are not readable through the API', () =>
    inTx(async (tx) => {
      for (const table of ['platform_config', 'platform_admins']) {
        await tx`savepoint s`
        await expect(asJwt(tx, { sub: USER, session_id: S1 }, (q) => q`select * from ${q('public.' + table)}`))
          .rejects.toThrow(/permission denied/)
        await tx`rollback to savepoint s`
      }
    }))
})
