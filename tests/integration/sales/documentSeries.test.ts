import postgres from 'postgres'
import { afterAll, describe, expect, it } from 'vitest'

import { nextDocumentNumber } from '../../../layers/core/server/contexts/sales'
import { createDb } from '../../../layers/core/server/shared/infrastructure/db/client'
import { createUnitOfWork } from '../../../layers/core/server/shared/infrastructure/unitOfWork'

// F6-T4 (SV5, D42): concurrent sales take consecutive numbers with no gaps, and a rollback returns its number.
const url = process.env.DATABASE_URL
const A = '00000000-0000-0000-0000-000000000001'
const OWNER = '00000001-0000-4000-8000-000000000001'

describe.skipIf(!url)('document series', () => {
  const { db, close } = createDb(url ?? 'postgresql://unused@127.0.0.1:1/x', { max: 20 })
  const uow = createUnitOfWork(() => db)
  const admin = postgres(process.env.DATABASE_ADMIN_URL ?? 'postgresql://postgres:postgres@127.0.0.1:54322/postgres', { max: 1 })
  const series = 'Z' + crypto.randomUUID().slice(0, 3)

  afterAll(async () => {
    await admin`delete from public.document_series where tenant_id = ${A} and series = ${series}`
    await Promise.all([admin.end(), close()])
  })

  it('50 concurrent numbers are 1..50; a rolled back one is reused', async () => {
    await admin`insert into public.document_series (tenant_id, doc_type, series) values (${A}, 'ticket', ${series})`
    const take = () => uow.run({ tenantId: A, userId: OWNER }, (tx) => nextDocumentNumber(tx, 'ticket', series))
    await expect(uow.run({ tenantId: A, userId: OWNER }, async (tx) => {
      await nextDocumentNumber(tx, 'ticket', series)
      throw new Error('rollback')
    })).rejects.toThrow('rollback')
    const numbers = (await Promise.all(Array.from({ length: 50 }, take))).map((r) => Number(r.number))
    expect(numbers.sort((a, b) => a - b)).toEqual(Array.from({ length: 50 }, (_, i) => i + 1))
  })
})
