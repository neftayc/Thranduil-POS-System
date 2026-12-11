import postgres from 'postgres'
import { afterAll, describe, expect, it } from 'vitest'

import { unitOfWork } from '../../layers/core/server/shared/infrastructure/unitOfWork'
import { createAgentCredential, credentialTenant, identificationTenant, revokeAgentCredential } from '../../layers/modules/agent/server/infrastructure/agentCredentials'
import { makeSupabaseAgentCatalog } from '../../layers/modules/agent/server/infrastructure/supabaseAgentCatalog'

// F8-T5 (D54): the connector's business comes from its credential, and the agent of A never reads B's catalog.
const ready = Boolean(process.env.DATABASE_URL && process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE)
const adminUrl = process.env.DATABASE_ADMIN_URL ?? 'postgresql://postgres:postgres@127.0.0.1:54322/postgres'
const A = { tenantId: '00000000-0000-0000-0000-000000000001', userId: '00000001-0000-4000-8000-000000000001' }
const B = { tenantId: '00000000-0000-0000-0000-000000000002', userId: '00000004-0000-4000-8000-000000000004' }

describe.skipIf(!ready)('agent credentials per business', () => {
  const admin = postgres(adminUrl, { max: 1, prepare: false })
  afterAll(async () => {
    await admin`delete from public.agent_credentials where label = 'zz-test'`
    await admin`delete from public.agent_identifications where user_code like 'ZZ%'`
    await admin`delete from public.customers where name = 'zz cliente B'`
    await admin.end({ timeout: 5 })
  })

  it('resolves each token to its own business, and a revoked one to none', async () => {
    const a = await unitOfWork.run(A, tx => createAgentCredential(tx, 'zz-test'))
    const b = await unitOfWork.run(B, tx => createAgentCredential(tx, 'zz-test'))
    expect(await credentialTenant(a.token)).toBe(A.tenantId)
    expect(await credentialTenant(b.token)).toBe(B.tenantId)
    expect(await credentialTenant(`${a.token}x`)).toBeNull()
    // Neither business can revoke the other's credential.
    expect(await unitOfWork.run(B, tx => revokeAgentCredential(tx, a.id))).toBe(false)
    expect(await unitOfWork.run(A, tx => revokeAgentCredential(tx, a.id))).toBe(true)
    expect(await credentialTenant(a.token)).toBeNull()
  })

  it('a /vincular code resolves only to the one business where it is pending and unexpired', async () => {
    const add = (tenant: string, code: string, status: string, expiresInMs: number) => admin`
      insert into public.agent_identifications (tenant_id, id, user_code, data)
      values (${tenant}, gen_random_uuid(), ${code}, ${admin.json({ status, expires_at: Date.now() + expiresInMs })})`
    await add(A.tenantId, 'ZZ0001', 'pending', 60_000)
    await add(B.tenantId, 'ZZ0001', 'approved', 60_000)
    await add(B.tenantId, 'ZZ0002', 'pending', -60_000)
    expect(await identificationTenant('ZZ0001')).toBe(A.tenantId)
    expect(await identificationTenant('ZZ0002')).toBeNull()
    // B issuing the same pending code makes it invalid for both: it never lands in the wrong business.
    await add(B.tenantId, 'ZZ0001', 'pending', 60_000)
    expect(await identificationTenant('ZZ0001')).toBe('ambiguous')
  })

  it("the catalog of A neither finds nor prices B's products or customers", async () => {
    const [product] = await admin`select id from public.products where tenant_id = ${B.tenantId} and active limit 1`
    // The seed gives B no customer: the test adds one and removes it in afterAll.
    const [customer] = await admin`insert into public.customers (tenant_id, name) values (${B.tenantId}, 'zz cliente B') returning id`
    const catalogA = makeSupabaseAgentCatalog({ tenantId: A.tenantId })
    const catalogB = makeSupabaseAgentCatalog({ tenantId: B.tenantId })
    expect(await catalogB.getProduct(product!.id)).not.toBeNull()
    expect(await catalogA.getProduct(product!.id)).toBeNull()
    expect(await catalogA.getProducts([product!.id])).toEqual([])
    if (customer) expect(await catalogA.customerExists(customer.id)).toBe(false)
  })
})
