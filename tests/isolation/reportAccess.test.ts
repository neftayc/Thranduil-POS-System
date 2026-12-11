import postgres from 'postgres'
import { afterAll, describe, expect, it } from 'vitest'

// F7: reports show costs, so only the backend runs them (reports.costs is checked by the routes); and the tenant
// policies must call current_tenant()/can_access_tenant() once per query, wrapped in (select ...), or a report over
// 100.000 lines takes tens of seconds under RLS.
const url = process.env.DATABASE_URL
const adminUrl = process.env.DATABASE_ADMIN_URL ?? 'postgresql://postgres:postgres@127.0.0.1:54322/postgres'

describe.skipIf(!url)('reports and tenant policies (F7)', () => {
  const admin = postgres(adminUrl, { max: 1, prepare: false })
  afterAll(() => admin.end())

  it('no session role can run a report function directly', async () => {
    const open = await admin`
      select p.proname, r.role from pg_proc p join pg_namespace n on n.oid = p.pronamespace,
        unnest(array['anon', 'authenticated']) as r(role)
      where n.nspname = 'public' and p.proname like 'report\\_%' and has_function_privilege(r.role, p.oid, 'execute')`
    expect(open).toEqual([])
  })

  it('every tenant policy evaluates the tenant functions once per query', async () => {
    const perRow = await admin`
      select tablename, policyname from pg_policies
      where schemaname = 'public'
        and (regexp_replace(coalesce(qual, '') || ' ' || coalesce(with_check, ''),
                            'SELECT (current_tenant|can_access_tenant)\\(\\)', '', 'g') ~ '(current_tenant|can_access_tenant)\\(\\)')`
    expect(perRow).toEqual([])
  })
})
