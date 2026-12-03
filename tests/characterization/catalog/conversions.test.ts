import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest'

import { api, cleanup, db, enabled, upsert } from './harness'

// F3-T4: current behaviour of POST /api/products/conversions-replace (replace_product_unit_conversions),
// GET /api/products/:id/conversions and the factor lookup resolve_product_uom_factor (cases V1–V8 and U1–U4).
describe.skipIf(!enabled)('characterization: unit conversions', () => {
  let id = ''
  beforeEach(async () => {
    id = String((await upsert({ p_sku: 'CHAR-V', p_name: 'Caracterización conversiones' })).body.id)
  })
  afterEach(cleanup)
  afterAll(() => db.end({ timeout: 5 }))

  const replace = (items: unknown) => api('replaceConversions', { p_product_id: id, p_items: items })
  const listed = async () => (await api('conversions', undefined, { id })).body.items
  const rows = async () =>
    (await db`select unit_name, factor_to_base::text, is_active from public.product_unit_conversions
              where product_id = ${id} order by unit_name`).map((r) => ({ ...r }))

  it('V1: one presentation → one row, read back by the GET route', async () => {
    expect(await replace([{ unit_name: 'caja', factor_to_base: 12 }])).toEqual({ status: 200, body: { ok: true } })
    expect(await rows()).toEqual([{ unit_name: 'caja', factor_to_base: '12.000000', is_active: true }])
    // F3-T8: the factor is a numeric string (D38); it was a JSON number.
    expect(await listed()).toEqual([{ unit_name: 'caja', factor_to_base: '12.000000', is_active: true }])
  })

  it('V2/V3/V8: the base unit and blank names are skipped; is_active=false is kept', async () => {
    await replace([
      { unit_name: 'unidad', factor_to_base: 1 },
      { unit_name: '  ', factor_to_base: 5 },
      { unit_name: 'docena', factor_to_base: 12, is_active: false }
    ])
    expect(await rows()).toEqual([{ unit_name: 'docena', factor_to_base: '12.000000', is_active: false }])
  })

  it('V4: a zero, negative or empty factor fails and leaves the previous presentations as they were', async () => {
    await replace([{ unit_name: 'caja', factor_to_base: 12 }])
    for (const factor of [0, -1, '']) {
      expect(await replace([{ unit_name: 'docena', factor_to_base: factor }])).toEqual({
        status: 400, // F3-T8: was 500
        body: { statusMessage: 'Factor inválido para unidad "docena"' }
      })
    }
    expect(await rows()).toEqual([{ unit_name: 'caja', factor_to_base: '12.000000', is_active: true }])
  })

  it('V5: caja and Cajas together are a repeated unit (F3-T8: was a 500 of the unique index)', async () => {
    expect(await replace([{ unit_name: 'caja', factor_to_base: 12 }, { unit_name: 'Cajas', factor_to_base: 10 }]))
      .toEqual({ status: 400, body: { statusMessage: 'Unidad "caja" repetida' } })
  })

  it('V6: a payload that is not an array leaves the product without presentations', async () => {
    await replace([{ unit_name: 'caja', factor_to_base: 12 }])
    expect(await replace({ unit_name: 'caja' })).toEqual({ status: 200, body: { ok: true } })
    expect(await rows()).toEqual([])
  })

  it('V7: an unknown unit fails with the catalog message', async () => {
    expect(await replace([{ unit_name: 'xyz', factor_to_base: 2 }])).toEqual({
      status: 400, // F3-T8: was 500
      body: { statusMessage: 'Unidad "xyz" no existe en catálogo' }
    })
  })

  it('U1–U4: factor of the base or empty unit, a configured one, an inactive one and one never configured', async () => {
    await replace([{ unit_name: 'caja', factor_to_base: 12 }, { unit_name: 'paquete', factor_to_base: 6, is_active: false }])
    const factor = async (unit: string) => {
      try {
        const [row] = await db`select public.resolve_product_uom_factor(${id}, ${unit})::text as f`
        return row!.f
      } catch (err) {
        return (err as Error).message
      }
    }
    expect({
      empty: await factor(''),
      base: await factor('unidad'),
      caja: await factor('caja'),
      inactive: await factor('paquete'),
      docena: await factor('docena')
    }).toEqual({
      empty: '1',
      base: '1',
      caja: '12.000000',
      inactive: 'Unidad "paquete" no configurada para este producto',
      docena: 'Unidad "docena" no configurada para este producto'
    })
  })
})
