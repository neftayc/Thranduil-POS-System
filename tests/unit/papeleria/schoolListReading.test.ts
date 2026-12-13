// F8-T11: the AI picks products for a school list, the code verifies. A pick that is not a candidate of its own line
// (another line's product, an invented key) is never offered, and stock and quantities come from the catalog.
import { describe, expect, it } from 'vitest'

import type { ProductHit, ProductSearch } from '../../../layers/core/server/contexts/catalog'
import type { AiProvider } from '../../../layers/core/server/shared/domain/aiProvider'
import { Money } from '../../../layers/core/server/shared/domain/money'
import { Quantity } from '../../../layers/core/server/shared/domain/quantity'
import { matchListItems } from '../../../layers/verticals/papeleria/server/application/schoolListReading'

const hit = (id: string, price: string, stock: string): ProductHit =>
  ({ id, sku: id, name: `Producto ${id}`, brand: null, unit: 'unidad', salePrice: Money.of(price), stockOnHand: Quantity.of(stock) })

const search: ProductSearch = { search: async (texts) => texts.map((_, i) => (i === 0 ? [hit('A', '2.50', '5'), hit('B', '3.00', '1')] : [hit('C', '1.00', '0')])) }
const ai = (picks: unknown): AiProvider => ({ json: async () => ({ picks }), embed: async () => [] })

describe('matchListItems', () => {
  it('solo acepta candidatos de la misma línea y calcula el stock con la cantidad pedida', async () => {
    const { matched } = await matchListItems(ai([
      { line: 0, best: 'c0_0', alternative: 'c1_0' }, // the alternative belongs to another line
      { line: 1, best: 'c0_1', alternative: null } // the pick belongs to another line
    ]), search, [{ qty: 6, item: 'lápiz', raw: '6 lápices' }, { qty: 0, item: 'cuaderno' }])

    expect(matched[0]).toMatchObject({ requested_qty: 6, best_match: { product_id: 'A', sale_price: 2.5, stock_on_hand: 5 }, alternatives: [], stock_status: 'low' })
    expect(matched[1]).toMatchObject({ requested_qty: 1, raw: 'cuaderno', best_match: null, stock_status: 'no_match' })
  })

  it('rechaza una lista sin productos', async () => {
    await expect(matchListItems(ai([]), search, [{ qty: 1, item: '  ' }])).rejects.toThrow('Se requiere un array de items')
  })
})
