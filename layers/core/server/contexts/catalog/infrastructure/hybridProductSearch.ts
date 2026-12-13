import { sql } from 'drizzle-orm'

import { Money } from '../../../shared/domain/money'
import { Quantity } from '../../../shared/domain/quantity'
import type { Tx } from '../../../shared/infrastructure/unitOfWork'
import type { ProductHit, ProductSearch } from '../application/ports'

type Row = { id: string; sku: string | null; name: string; brand: string | null; unit: string; sale_price: string | null; stock_on_hand: string | null }

/**
 * ProductSearch over search_products_hybrid (words and trigrams plus vectors, fused with RRF), limited to the
 * business of the transaction, with the price and stock of product_catalog_lite. Without `embed` (or if it fails) the
 * search is lexical only: vectors improve recall, they never block it. `run` is the request's unit of work; the
 * vectors are computed before it, so the transaction does not wait on the AI.
 */
export const makeHybridProductSearch = (
  run: <T>(fn: (tx: Tx) => Promise<T>) => Promise<T>,
  embed?: (texts: readonly string[]) => Promise<number[][]>
): ProductSearch => ({
  async search(texts, limit) {
    const vectors = embed ? await embed(texts).catch(() => []) : []
    return run(async (tx) => {
      const results: ProductHit[][] = []
      for (const [i, text] of texts.entries()) {
        const vector = vectors[i] ? JSON.stringify(vectors[i]) : null
        const rows = await tx.execute<Row>(sql`
          select c.id, c.sku, c.name, c.brand, c.unit, c.sale_price::text, c.stock_on_hand::text
            from public.search_products_hybrid(${text}, ${vector}::public.vector, ${limit}) h
            join public.product_catalog_lite c on c.id = h.product_id and c.tenant_id = public.current_tenant()
           order by h.rrf_score desc`)
        results.push(rows.map((r) => ({
          id: r.id, sku: r.sku, name: r.name, brand: r.brand, unit: r.unit,
          salePrice: Money.fromNumeric(r.sale_price ?? '0'), stockOnHand: Quantity.of(r.stock_on_hand ?? '0')
        })))
      }
      return results
    })
  }
})
