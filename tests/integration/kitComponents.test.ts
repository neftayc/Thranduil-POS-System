import postgres from 'postgres'
import { afterAll, describe, expect, it } from 'vitest'

// F3-T2: the database rules of a kit's composition, on the two-business seed. Each case runs in a rolled-back
// transaction as postgres (no RLS), so only the constraints are under test.
const adminUrl = process.env.DATABASE_ADMIN_URL ?? 'postgresql://postgres:postgres@127.0.0.1:54322/postgres'
const A = '00000000-0000-0000-0000-000000000001'
const B = '00000000-0000-0000-0000-000000000002'

describe.skipIf(!process.env.DATABASE_URL)('kit_components', () => {
  const admin = postgres(adminUrl, { max: 1, prepare: false })
  afterAll(() => admin.end({ timeout: 5 }))

  const inTx = (fn: (_tx: postgres.TransactionSql) => Promise<void>) =>
    admin
      .begin(async (tx) => {
        await fn(tx)
        throw new Error('rollback')
      })
      .catch((err: Error) => {
        if (err.message !== 'rollback') throw err
      })

  const product = async (tx: postgres.TransactionSql, tenant: string, sku: string) =>
    (await tx`select id from public.products where tenant_id = ${tenant} and sku = ${sku}`)[0]!.id as string

  it('existing products are stock items with empty attributes', async () => {
    const rows = await admin`select distinct item_kind, attributes from public.products`
    expect(rows).toEqual([{ item_kind: 'stock_item', attributes: {} }])
  })

  it('stores a kit, rejects duplicates, bad quantities, self-reference and components of another business', () =>
    inTx(async (tx) => {
      const [kit, c1, c2, other] = [
        await product(tx, A, 'SEED-001'), await product(tx, A, 'SEED-002'), await product(tx, A, 'SEED-003'),
        await product(tx, B, 'SEED-001')
      ]
      await tx`update public.products set item_kind = 'kit' where id = ${kit}`
      await tx`insert into public.kit_components (tenant_id, kit_id, component_id, qty)
               values (${A}, ${kit}, ${c1}, 2), (${A}, ${kit}, ${c2}, 0.5)`

      const rejects = async (values: [string, string, string, number], error: RegExp) => {
        await tx`savepoint s`
        await expect(tx`insert into public.kit_components (tenant_id, kit_id, component_id, qty)
                        values (${values[0]}, ${values[1]}, ${values[2]}, ${values[3]})`).rejects.toThrow(error)
        await tx`rollback to savepoint s`
      }
      await rejects([A, kit, c1, 1], /kit_components_pkey/)
      await rejects([A, kit, c2, 0], /kit_components_qty_check/)
      await rejects([A, kit, kit, 1], /kit_components_check/)
      await rejects([A, kit, other, 1], /kit_components_tenant_id_component_id_fkey/)

      await expect(tx`update public.products set item_kind = 'pack' where id = ${kit}`).rejects.toThrow(/item_kind_check/)
    }))
})
