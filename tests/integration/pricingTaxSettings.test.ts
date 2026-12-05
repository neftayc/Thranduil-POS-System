import postgres from 'postgres'
import { afterAll, describe, expect, it } from 'vitest'

// F4-T3: tax category per product (from products.taxable) and the business's default customer group, on the seed.
// Each case runs in a rolled-back transaction as postgres, so only the columns and their checks are under test.
const adminUrl = process.env.DATABASE_ADMIN_URL ?? 'postgresql://postgres:postgres@127.0.0.1:54322/postgres'

describe.skipIf(!process.env.DATABASE_URL)('pricing tax settings', () => {
  const admin = postgres(adminUrl, { max: 1, prepare: false })
  afterAll(() => admin.end({ timeout: 5 }))

  const rejects = async (tx: postgres.TransactionSql, query: () => Promise<unknown>, error: RegExp) => {
    await tx`savepoint s`
    await expect(query()).rejects.toThrow(error)
    await tx`rollback to savepoint s`
  }

  it('products start taxed (seed products are taxable) and accept only the three SUNAT categories', () =>
    admin.begin(async (tx) => {
      expect(await tx`select distinct tax_category from public.products`).toEqual([{ tax_category: 'taxed' }])
      const [{ id }] = await tx`select id from public.products where sku = 'SEED-001' limit 1` as unknown as [{ id: string }]
      for (const category of ['exempt', 'unaffected', 'taxed']) {
        await tx`update public.products set tax_category = ${category} where id = ${id}`
      }
      await rejects(tx, () => tx`update public.products set tax_category = 'zero' where id = ${id}`, /products_tax_category_check/)
      throw new Error('rollback')
    }).catch((err: Error) => { if (err.message !== 'rollback') throw err }))

  it('every business defaults to «minorista», stored as a lower-case code', () =>
    admin.begin(async (tx) => {
      expect(await tx`select distinct default_customer_group from public.tenant_settings`).toEqual([{ default_customer_group: 'minorista' }])
      await tx`update public.tenant_settings set default_customer_group = 'mayorista'`
      await rejects(tx, () => tx`update public.tenant_settings set default_customer_group = 'Mayorista'`, /tenant_settings_default_customer_group_check/)
      await rejects(tx, () => tx`update public.tenant_settings set default_customer_group = ''`, /tenant_settings_default_customer_group_check/)
      throw new Error('rollback')
    }).catch((err: Error) => { if (err.message !== 'rollback') throw err }))
})
