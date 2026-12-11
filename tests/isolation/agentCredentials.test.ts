import postgres from 'postgres'
import { afterAll, describe, expect, it } from 'vitest'

import { unitOfWork } from '../../layers/core/server/shared/infrastructure/unitOfWork'
import { createAgentCredential, credentialTenant, revokeAgentCredential } from '../../layers/modules/agent/server/infrastructure/agentCredentials'
import { makeSupabaseAgentCatalog } from '../../layers/modules/agent/server/infrastructure/supabaseAgentCatalog'

// F8-T5 (D54): the connector's business comes from its credential, and the agent of A never reads B's catalog.
const ready = Boolean(process.env.DATABASE_URL && process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE)
const adminUrl = process.env.DATABASE_ADMIN_URL ?? 'postgresql://postgres:postgres@127.0.0.1:54322/postgres'
const A = { tenantId: '00000000-0000-0000-0000-000000000001', userId: '00000001-0000-4000-8000-000000000001' }
const B = { tenantId: '00000000-0000-0000-0000-0000000000a1', userId: '000000a0-0000-4000-8000-0000000000a0' }

describe.skipIf(!ready)('agent credentials per business', () => {
  const admin = postgres(adminUrl, { max: 1, prepare: false })
  afterAll(async () => {
    await admin`delete from public.agent_credentials where label = 'zz-test'`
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

  it("the catalog of A neither finds nor prices B's products or customers", async () => {
    const [product] = await admin`select id from public.products where tenant_id = ${B.tenantId} and active limit 1`
    const [customer] = await admin`select id from public.customers where tenant_id = ${B.tenantId} limit 1`
    const catalogA = makeSupabaseAgentCatalog({ tenantId: A.tenantId })
    const catalogB = makeSupabaseAgentCatalog({ tenantId: B.tenantId })
    expect(await catalogB.getProduct(product!.id)).not.toBeNull()
    expect(await catalogA.getProduct(product!.id)).toBeNull()
    expect(await catalogA.getProducts([product!.id])).toEqual([])
    if (customer) expect(await catalogA.customerExists(customer.id)).toBe(false)
  })
})
