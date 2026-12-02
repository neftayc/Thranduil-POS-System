import { describe, expect, it } from 'vitest'

import {
  UnitCatalog,
  buildConversions,
  categoryCode,
  categoryName,
  factorFor,
  generateSku,
  kitComposition,
  normalizeSku,
  productData
} from '../../../layers/core/server/contexts/catalog'
import { ValidationError } from '../../../layers/core/server/shared/domain/errors'

// Same units as the seed of business A (F3-T3): rollo is inactive.
const units = new UnitCatalog([
  { code: 'unidad', label: 'Unidad', active: true },
  { code: 'caja', label: 'Caja', active: true },
  { code: 'paquete', label: 'Paquete', active: true },
  { code: 'docena', label: 'Docena', active: true },
  { code: 'rollo', label: 'Rollo', active: false }
])

const fails = (fn: () => unknown, message: string) => {
  expect(fn).toThrow(ValidationError)
  expect(fn).toThrow(message)
}

describe('Sku', () => {
  it('trims and upper-cases; empty means none', () => {
    expect(normalizeSku(' ab-1 ')).toBe('AB-1')
    expect(normalizeSku('  ')).toBeNull()
    expect(normalizeSku(null)).toBeNull()
  })

  it('generates SKU-<BASE>-<suffix> from the name, ITEM when nothing is left', () => {
    expect(generateSku('Cuaderno A4 100h', 'a1b2c3d4')).toBe('SKU-CUADERNO-A1B2C3D4')
    expect(generateSku('Lápiz', 'x')).toBe('SKU-LAPIZ-X')
    expect(generateSku('¡¡!!', 'x')).toBe('SKU-ITEM-X')
  })
})

describe('UnitCatalog (C5)', () => {
  it('resolves code, label and plural «s» against active units only', () => {
    expect(['UNIDAD', 'cajas', 'Paquetes', ' Docena ', 'cajas '].map((t) => units.resolve(t))).toEqual([
      'unidad', 'caja', 'paquete', 'docena', 'caja'
    ])
    expect([units.resolve('unidades'), units.resolve('xyz'), units.resolve('rollo'), units.resolve(''), units.resolve(null)])
      .toEqual([null, null, null, null, null])
  })

  it('require fails with the catalog message', () => {
    fails(() => units.require('xyz'), 'Unidad "xyz" no existe en catálogo')
    fails(() => units.require(undefined), 'Unidad "" no existe en catálogo')
  })
})

describe('Category (C6, C7)', () => {
  it('derives the code like normalize_category_code', () => {
    expect(categoryCode('Útiles Escolares')).toBe('útiles_escolares')
    expect(categoryCode(' útiles escolares ')).toBe('útiles_escolares')
    expect(categoryCode('Lápices y colores')).toBe('lápices_y_colores')
    expect(categoryCode('_Oficina & Más!_')).toBe('oficina__más')
    expect(categoryCode('Niño  Ñandú 2')).toBe('niño_ñandú_2')
  })

  it('rejects a name that leaves no code and treats blank names as none', () => {
    fails(() => categoryCode('!!!'), 'Categoría "!!!" inválida')
    expect([categoryName('  '), categoryName(undefined), categoryName(' Oficina ')]).toEqual([null, null, 'Oficina'])
  })
})

describe('productData (C1, C3, C12, C13)', () => {
  it('applies the defaults of the current upsert', () => {
    const data = productData({ name: ' Cuaderno ', sku: ' ab-1 ', brand: '', barcode: ' ' }, units)
    expect(data).toMatchObject({
      id: null, sku: 'AB-1', name: 'Cuaderno', baseUnit: 'unidad', brand: null, barcode: null, categoryName: null,
      active: true, itemKind: 'stock_item', attributes: {}
    })
    expect(data.minStock.isZero()).toBe(true)
  })

  it('keeps given values', () => {
    const data = productData(
      { id: 'p1', name: 'Caja de clips', unit: 'Cajas', active: false, minStock: '2.5', itemKind: 'kit', categoryName: ' Oficina ' },
      units
    )
    expect(data).toMatchObject({ id: 'p1', baseUnit: 'caja', active: false, itemKind: 'kit', categoryName: 'Oficina' })
    expect(data.minStock.toString()).toBe('2.500')
  })

  it('rejects a blank name, an unknown unit and module attributes', () => {
    fails(() => productData({ name: '   ' }, units), 'Nombre obligatorio')
    fails(() => productData({ name: 'X', unit: 'rollo' }, units), 'Unidad "rollo" no existe en catálogo')
    fails(() => productData({ name: 'X', attributes: { color: 'rojo' } }, units), 'Atributos no permitidos')
  })
})

describe('buildConversions (V1–V8)', () => {
  it('keeps valid presentations, skips the base unit and blank names, keeps is_active=false', () => {
    expect(
      buildConversions(
        [
          { unit_name: 'Cajas', factor_to_base: 12 },
          { unit_name: 'unidad', factor_to_base: 1 },
          { unit_name: '  ', factor_to_base: 5 },
          { unit_name: 'docena', factor_to_base: '12.0000004', is_active: false }
        ],
        'unidad',
        units
      )
    ).toEqual([
      { unit: 'caja', factorToBase: '12.000000', active: true },
      { unit: 'docena', factorToBase: '12.000000', active: false }
    ])
  })

  it('anything that is not a list means no presentations', () => {
    expect(buildConversions({ unit_name: 'caja' }, 'unidad', units)).toEqual([])
  })

  it('rejects a bad factor, an unknown unit and a repeated unit', () => {
    for (const factor of [0, -1, '', 'abc', null, Number.NaN, '0.0000001']) {
      fails(() => buildConversions([{ unit_name: 'caja', factor_to_base: factor }], 'unidad', units), 'Factor inválido para unidad "caja"')
    }
    fails(() => buildConversions([{ unit_name: 'xyz', factor_to_base: 2 }], 'unidad', units), 'Unidad "xyz" no existe en catálogo')
    fails(
      () => buildConversions([{ unit_name: 'caja', factor_to_base: 12 }, { unit_name: 'Cajas', factor_to_base: 10 }], 'unidad', units),
      'Unidad "caja" repetida'
    )
  })
})

describe('factorFor (U1–U4)', () => {
  const conversions = [
    { unit: 'caja', factorToBase: '12.000000', active: true },
    { unit: 'paquete', factorToBase: '6.000000', active: false }
  ]

  it('is 1 for no unit or the base unit, the factor for an active presentation', () => {
    const base = { unit: 'unidad', factor: '1' }
    expect([factorFor('', 'unidad', conversions, units), factorFor(null, 'unidad', conversions, units)]).toEqual([base, base])
    expect(factorFor('Unidad', 'unidad', conversions, units)).toEqual(base)
    expect(factorFor('cajas', 'unidad', conversions, units)).toEqual({ unit: 'caja', factor: '12.000000' })
  })

  it('fails for an inactive or unconfigured presentation and for an unknown unit', () => {
    fails(() => factorFor('paquete', 'unidad', conversions, units), 'Unidad "paquete" no configurada para este producto')
    fails(() => factorFor('Docenas', 'unidad', conversions, units), 'Unidad "docena" no configurada para este producto')
    fails(() => factorFor('xyz', 'unidad', conversions, units), 'Unidad "xyz" no existe en catálogo')
  })
})

describe('kitComposition (D50)', () => {
  const stock = (productId: string, qty: string | number = 1) => ({ productId, qty, kind: 'stock_item' as const })

  it('returns the components of a kit with their base quantity', () => {
    const result = kitComposition('kit', 'kit', [stock('a', '2'), stock('b', 0.5)])
    expect(result.map((c) => [c.productId, c.qty.toString()])).toEqual([['a', '2.000'], ['b', '0.500']])
  })

  it('a product that is not a kit has no components', () => {
    expect(kitComposition('p', 'stock_item', [])).toEqual([])
    fails(() => kitComposition('p', 'service', [stock('a')]), 'solo un kit tiene componentes')
  })

  it('rejects an empty, self-referencing, foreign, non-stock, repeated or zero-quantity composition', () => {
    fails(() => kitComposition('kit', 'kit', []), 'necesita al menos un componente')
    fails(() => kitComposition('kit', 'kit', [stock('kit')]), 'no puede contenerse a sí mismo')
    fails(() => kitComposition('kit', 'kit', [{ productId: 'b', qty: 1, kind: null }]), 'productos con stock del negocio')
    fails(() => kitComposition('kit', 'kit', [{ productId: 's', qty: 1, kind: 'service' }]), 'productos con stock del negocio')
    fails(() => kitComposition('kit', 'kit', [stock('a'), stock('a')]), 'componente repetido')
    for (const qty of [0, -1, 'x']) fails(() => kitComposition('kit', 'kit', [stock('a', qty)]), 'mayor que cero')
  })
})
