import { describe, expect, it } from 'vitest'

import {
  convertUnit,
  findSimilarProducts,
  getConversions,
  getKitComponents,
  replaceConversions,
  saveProduct,
  type CatalogPorts,
  type ItemKind,
  type KitComponent,
  type ProductRecord,
  type SimilarProduct,
  type UnitConversion
} from '../../../layers/core/server/contexts/catalog'
import { NotFoundError, ValidationError } from '../../../layers/core/server/shared/domain/errors'
import { Money } from '../../../layers/core/server/shared/domain/money'
import { Quantity } from '../../../layers/core/server/shared/domain/quantity'

// In-memory catalog of one business: products, categories, presentations, kits and what the other ports received.
const fakePorts = (suffixes = ['A1B2']) => {
  const products = new Map<string, ProductRecord>()
  const categories = new Map<string, { id: string; name: string }>([['oficina', { id: 'cat-1', name: 'Oficina' }]])
  const conversions = new Map<string, UnitConversion[]>()
  const kits = new Map<string, KitComponent[]>()
  const prices: [string, string][] = []
  const stock: [string, Quantity, { qty: Quantity; unitCost: string } | null][] = []
  const events: [string, Record<string, unknown>][] = []
  const similar: SimilarProduct[] = []
  let next = 0
  const ports: CatalogPorts = {
    repo: {
      units: async () => ['unidad', 'caja', 'paquete'].map((code) => ({ code, label: code, active: true })),
      findProduct: async (id) => products.get(id) ?? null,
      findProductBySku: async (sku) => [...products.values()].find((p) => p.sku === sku) ?? null,
      skuExists: async (sku) => [...products.values()].some((p) => p.sku === sku),
      ensureCategory: async (code, name) => {
        if (!categories.has(code)) categories.set(code, { id: `cat-${code}`, name })
        return categories.get(code)!
      },
      saveProduct: async (product) => {
        const id = product.id ?? `p${++next}`
        products.set(id, { ...product, id })
        return id
      },
      conversions: async (id) => conversions.get(id) ?? [],
      replaceConversions: async (id, list) => void conversions.set(id, [...list]),
      itemKinds: async (ids) =>
        new Map(ids.filter((id) => products.has(id)).map((id): [string, ItemKind] => [id, products.get(id)!.itemKind])),
      kitComponents: async (id) => kits.get(id) ?? [],
      replaceKitComponents: async (id, list) => void kits.set(id, [...list]),
      findByName: async (name) => similar.filter((p) => p.name.toLowerCase() === name.toLowerCase())
    },
    basePrice: { setRetailPrice: async (id, price) => void prices.push([id, price.toNumericString()]) },
    stock: { save: async (id, minStock, initial) => void stock.push([id, minStock, initial]) },
    events: { publish: async (type, payload) => void events.push([type, payload]) },
    skuSuffix: () => suffixes.shift() ?? 'LAST'
  }
  return { ports, products, kits, prices, stock, events, similar }
}

describe('saveProduct', () => {
  it('creates with defaults, generated SKU, price 0 and a ProductCreated event', async () => {
    const f = fakePorts()
    const { id } = await saveProduct(f.ports, { name: 'Cuaderno A4' })
    expect(f.products.get(id)).toMatchObject({ sku: 'SKU-CUADERNO-A1B2', baseUnit: 'unidad', active: true, itemKind: 'stock_item', categoryId: null })
    expect(f.prices).toEqual([[id, '0.00']])
    expect(f.stock).toEqual([[id, Quantity.of(0), null]])
    expect(f.events).toEqual([['ProductCreated', expect.objectContaining({ productId: id, sku: 'SKU-CUADERNO-A1B2' })]])
  })

  it('retries the generated SKU on a collision and gives up after 5 attempts', async () => {
    const f = fakePorts(['X', 'X', 'Y'])
    await saveProduct(f.ports, { name: 'Lápiz' })
    expect((await saveProduct(f.ports, { name: 'Lápiz' })).id).toBe('p2')
    expect(f.products.get('p2')!.sku).toBe('SKU-LAPIZ-Y')
    const g = fakePorts(Array(6).fill('Z'))
    await saveProduct(g.ports, { name: 'Lápiz' })
    await expect(saveProduct(g.ports, { name: 'Lápiz' })).rejects.toThrow('No se pudo generar un SKU único')
  })

  it('without id, an existing SKU edits that product; an empty SKU, category or kind keep the previous ones', async () => {
    const f = fakePorts()
    const { id } = await saveProduct(f.ports, { sku: 'c4', name: 'C4', categoryName: ' oficina ' })
    expect(await saveProduct(f.ports, { sku: 'C4', name: 'C4 bis' })).toEqual({ id })
    await saveProduct(f.ports, { id, name: 'C4 ter', unit: 'cajas' })
    expect(f.products.get(id)).toMatchObject({ sku: 'C4', name: 'C4 ter', baseUnit: 'caja', categoryId: 'cat-1', categoryName: 'Oficina' })
    expect(f.events.at(-1)).toEqual(['ProductUpdated', { productId: id, changed: ['name', 'baseUnit'] }])
  })

  it('creates a new category, passes the price and the opening stock; an edit passes no opening stock (F5-T13)', async () => {
    const f = fakePorts()
    const { id } = await saveProduct(f.ports, {
      name: 'Témperas', categoryName: 'Material de Arte', salePrice: '4.505', minStock: 2, initialStock: '7', initialCost: '1.5'
    })
    expect(f.products.get(id)).toMatchObject({ categoryId: 'cat-material_de_arte', categoryName: 'Material de Arte' })
    expect(f.prices).toEqual([[id, '4.51']])
    expect(f.stock).toEqual([[id, Quantity.of(2), { qty: Quantity.of(7), unitCost: '1.5' }]])
    await saveProduct(f.ports, { id, name: 'Témperas', initialStock: '3', initialCost: '9' })
    expect(f.stock.at(-1)).toEqual([id, Quantity.of(0), null])
  })

  it('rejects an unknown id, a blank name and an unknown unit before writing', async () => {
    const f = fakePorts()
    await expect(saveProduct(f.ports, { id: 'nope', name: 'X' })).rejects.toBeInstanceOf(NotFoundError)
    await expect(saveProduct(f.ports, { name: ' ' })).rejects.toBeInstanceOf(ValidationError)
    await expect(saveProduct(f.ports, { name: 'X', unit: 'rollo' })).rejects.toThrow('Unidad "rollo" no existe en catálogo')
    expect(f.products.size + f.events.length).toBe(0)
  })

  it('kits: need stock components of the business; a change of kind clears the composition', async () => {
    const f = fakePorts(['1', '2', '3'])
    const { id: pen } = await saveProduct(f.ports, { name: 'Lapicero' })
    await expect(saveProduct(f.ports, { name: 'Kit', itemKind: 'kit' })).rejects.toThrow(/al menos un componente/)
    await expect(saveProduct(f.ports, { name: 'Kit', itemKind: 'kit', components: [{ productId: 'other', qty: 1 }] }))
      .rejects.toThrow(/productos con stock del negocio/)

    const { id: kit } = await saveProduct(f.ports, { name: 'Kit', itemKind: 'kit', components: [{ productId: pen, qty: '2' }] })
    expect(await getKitComponents(f.ports, kit)).toEqual([{ productId: pen, qty: Quantity.of(2) }])
    await saveProduct(f.ports, { id: kit, name: 'Kit escolar' })
    expect(f.kits.get(kit)).toHaveLength(1) // editing without components keeps them
    await saveProduct(f.ports, { id: kit, name: 'Kit escolar', itemKind: 'service' })
    expect(f.kits.get(kit)).toEqual([])
  })
})

describe('conversions', () => {
  it('replaces the presentations, publishes the event and converts units', async () => {
    const f = fakePorts()
    const { id } = await saveProduct(f.ports, { name: 'Hojas' })
    await replaceConversions(f.ports, id, [{ unit_name: 'Cajas', factor_to_base: 500 }, { unit_name: 'unidad', factor_to_base: 9 }])
    expect(await getConversions(f.ports, id)).toEqual([{ unit: 'caja', factorToBase: '500.000000', active: true }])
    expect(f.events.at(-1)).toEqual(['ProductConversionsReplaced', { productId: id, units: ['caja'] }])
    expect(await convertUnit(f.ports, id, 'caja')).toEqual({ unit: 'caja', factor: '500.000000' })
    expect(await convertUnit(f.ports, id, null)).toEqual({ unit: 'unidad', factor: '1' })
    await expect(convertUnit(f.ports, id, 'paquete')).rejects.toBeInstanceOf(ValidationError)
  })

  it('an unknown product: replace and convert fail with 404, reading gives an empty list', async () => {
    const f = fakePorts()
    await expect(replaceConversions(f.ports, 'nope', [])).rejects.toBeInstanceOf(NotFoundError)
    await expect(convertUnit(f.ports, 'nope', 'caja')).rejects.toBeInstanceOf(NotFoundError)
    expect(await getConversions(f.ports, 'nope')).toEqual([])
  })
})

describe('findSimilarProducts', () => {
  const row = (id: string, name: string, brand: string | null, active = true): SimilarProduct => ({
    id, sku: id, name, brand, unit: 'unidad', active,
    stockOnHand: Quantity.of(0), avgCost: '0.0000', salePrice: Money.zero()
  })

  it('same name ignoring case and exactly the same brand, without the excluded id; active first, then by name', async () => {
    const f = fakePorts()
    f.similar.push(row('a', 'Borrador', 'Pelikan', false), row('b', 'borrador', 'Pelikan'), row('c', 'BORRADOR', 'Pelikan'),
      row('d', 'Borrador', 'pelikan'), row('e', 'Borrador', null))
    const res = await findSimilarProducts(f.ports, { name: ' borrador ', brand: 'Pelikan ', excludeId: 'c' })
    expect(res).toMatchObject({ exists: true, requested: { name: 'borrador', brand: 'Pelikan' }, matchesCount: 2 })
    expect(res.match?.id).toBe('b')
    expect((await findSimilarProducts(f.ports, { name: 'Borrador', brand: '' })).match?.id).toBe('e')
    expect(await findSimilarProducts(f.ports, { name: 'Regla' })).toMatchObject({ exists: false, match: null, matchesCount: 0 })
    await expect(findSimilarProducts(f.ports, { name: '' })).rejects.toThrow('Nombre de producto obligatorio.')
  })
})
