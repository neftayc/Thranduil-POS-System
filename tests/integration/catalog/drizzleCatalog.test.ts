import { sql } from 'drizzle-orm'
import postgres from 'postgres'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import {
  convertUnit,
  findSimilarProducts,
  getConversions,
  getKitComponents,
  makeCatalogPorts,
  replaceConversions,
  saveProduct
} from '../../../layers/core/server/contexts/catalog'
import { createDb } from '../../../layers/core/server/shared/infrastructure/db/client'
import { createUnitOfWork, type Tx } from '../../../layers/core/server/shared/infrastructure/unitOfWork'

// F3-T7: the catalog use cases over the Drizzle adapters, as app_backend on the two-business seed. Every case runs in
// a rolled-back transaction of business A (owner), so the seed stays as it was.
const url = process.env.DATABASE_URL
const A = '00000000-0000-0000-0000-000000000001'
const B = '00000000-0000-0000-0000-000000000002'
const OWNER_A = '00000001-0000-4000-8000-000000000001'

describe.skipIf(!url)('catalog over Drizzle', () => {
  const { db, close } = createDb(url ?? 'postgresql://unused@127.0.0.1:1/x', { max: 1 })
  const uow = createUnitOfWork(() => db)
  // Rows of business B are invisible from A: their ids are read as postgres.
  const admin = postgres(process.env.DATABASE_ADMIN_URL ?? 'postgresql://postgres:postgres@127.0.0.1:54322/postgres', { max: 1 })
  let foreign = ''
  beforeAll(async () => {
    foreign = (await admin`select id from public.products where tenant_id = ${B} and sku = 'SEED-001'`)[0]!.id
  })
  afterAll(() => Promise.all([close(), admin.end({ timeout: 5 })]))

  const ROLLBACK = new Error('rollback')
  // Each case builds its ports on the transaction: `const ports = makeCatalogPorts(tx, A)`.
  const inA = (fn: Parameters<typeof uow.run>[1]) =>
    uow.run({ tenantId: A, userId: OWNER_A }, async (tx) => {
      await fn(tx)
      throw ROLLBACK
    }).catch((err) => { if (err !== ROLLBACK) throw err })

  const row = async (tx: Tx, query: ReturnType<typeof sql>) => (await tx.execute<Record<string, unknown>>(query))[0]

  it('creates a product with balance, retail price, search index and its events', () =>
    inA(async (tx) => {
      const ports = makeCatalogPorts(tx, A)
      const { id } = await saveProduct(ports, { name: 'Integración T7', categoryName: 'Material de Arte T7' })
      expect(await row(tx, sql`select p.sku, p.unit, p.product_type, p.tenant_id, c.sort_order > 0 as sorted
        from public.products p join public.product_categories c on c.id = p.category_id where p.id = ${id}`))
        .toEqual({ sku: expect.stringMatching(/^SKU-INTEGRAC-[0-9A-F]{8}$/), unit: 'unidad', product_type: 'Material de Arte T7', tenant_id: A, sorted: true })
      expect(await row(tx, sql`select stock_on_hand::text, avg_cost::text, min_stock::text from public.inventory_balances where product_id = ${id}`))
        .toEqual({ stock_on_hand: '0.000', avg_cost: '0.0000', min_stock: '0.000' })
      expect(await row(tx, sql`select sale_price::text, created_by from public.product_prices where product_id = ${id} and is_current`))
        .toEqual({ sale_price: '0.00', created_by: OWNER_A })
      expect(await row(tx, sql`select search_text from public.product_search_index where product_id = ${id}`))
        .toEqual({ search_text: expect.stringMatching(/integracion t7/) })
      expect(await tx.execute(sql`select type, tenant_id from public.outbox_events where payload->>'productId' = ${id} order by type`))
        .toEqual([{ type: 'BasePriceChanged', tenant_id: A }, { type: 'ProductCreated', tenant_id: A }])
    }))

  it('edits by SKU, keeps the category, closes the old price and copies the minimum; stock only enters on creation (F5-T13)', () =>
    inA(async (tx) => {
      const ports = makeCatalogPorts(tx, A)
      const { id } = await saveProduct(ports, { sku: 't7-a', name: 'T7 A', categoryName: 'oficina', salePrice: 5, initialStock: 7, initialCost: '1.5' })
      expect(await saveProduct(ports, { sku: 'T7-A', name: 'T7 A bis', salePrice: '6', initialStock: 3, initialCost: '9', minStock: 2 }))
        .toEqual({ id })
      expect(await row(tx, sql`select name, product_type, sale_price::text, stock_on_hand::text, avg_cost::text, min_stock::text
        from public.products where id = ${id}`))
        .toEqual({ name: 'T7 A bis', product_type: 'Oficina', sale_price: '6.00', stock_on_hand: '7.000', avg_cost: '1.5000', min_stock: '2.000' })
      expect(await tx.execute(sql`select sale_price::text, is_current from public.product_prices where product_id = ${id} order by is_current`))
        .toEqual([{ sale_price: '5.00', is_current: false }, { sale_price: '6.00', is_current: true }])
      expect(await row(tx, sql`select stock_on_hand::text, avg_cost::text, min_stock::text from public.inventory_balances where product_id = ${id}`))
        .toEqual({ stock_on_hand: '7.000', avg_cost: '1.5000', min_stock: '2.000' })
      expect(await tx.execute(sql`select movement_type, qty::text from public.stock_movements where product_id = ${id}`))
        .toEqual([{ movement_type: 'adjustment_in', qty: '7.000' }])
    }))

  it('replaces, reads and converts presentations', () =>
    inA(async (tx) => {
      const ports = makeCatalogPorts(tx, A)
      const { id } = await saveProduct(ports, { sku: 'T7-B', name: 'T7 B' })
      await replaceConversions(ports, id, [{ unit_name: 'Cajas', factor_to_base: 12 }, { unit_name: 'paquete', factor_to_base: '10', is_active: false }])
      await replaceConversions(ports, id, [{ unit_name: 'caja', factor_to_base: 24 }])
      expect(await getConversions(ports, id)).toEqual([{ unit: 'caja', factorToBase: '24.000000', active: true }])
      expect(await convertUnit(ports, id, 'cajas')).toEqual({ unit: 'caja', factor: '24.000000' })
      expect(await getConversions(ports, 'not-a-uuid')).toEqual([])
    }))

  it('saves a kit composition with components of the business only', () =>
    inA(async (tx) => {
      const ports = makeCatalogPorts(tx, A)
      const pen = String((await row(tx, sql`select id from public.products where sku = 'SEED-001'`))!.id)
      await expect(saveProduct(ports, { name: 'Kit T7', itemKind: 'kit', components: [{ productId: foreign, qty: 1 }] }))
        .rejects.toThrow(/productos con stock del negocio/)
      const { id } = await saveProduct(ports, { name: 'Kit T7', itemKind: 'kit', components: [{ productId: pen, qty: '2.5' }] })
      expect((await getKitComponents(ports, id)).map((c) => [c.productId, c.qty.toNumericString()])).toEqual([[pen, '2.500']])
    }))

  it('does not see products of another business', () =>
    inA(async (tx) => {
      const ports = makeCatalogPorts(tx, A)
      await expect(saveProduct(ports, { id: foreign, name: 'Intruso' })).rejects.toThrow('Producto no encontrado')
      expect(await getConversions(ports, foreign)).toEqual([])
    }))

  it('finds similar products by name ignoring case and exact brand', () =>
    inA(async (tx) => {
      const ports = makeCatalogPorts(tx, A)
      await saveProduct(ports, { sku: 'T7-S1', name: 'Similar T7', brand: 'Marca' })
      await saveProduct(ports, { sku: 'T7-S2', name: 'similar t7', brand: 'Otra' })
      const res = await findSimilarProducts(ports, { name: 'SIMILAR T7', brand: 'Marca' })
      expect(res).toMatchObject({ exists: true, matchesCount: 1, match: { sku: 'T7-S1', unit: 'unidad' } })
    }))
})
