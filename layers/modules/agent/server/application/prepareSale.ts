import type { Product } from './contracts'
import type { OrderInterpretation as Interpretation } from './agent1Contracts'
import { descriptionWithoutQuantity } from './grounding'
import { applyConventions, brandVocabulary, closestCandidates, decideMatch, type MatchDecision, type RetrievedDoc } from './productSearch'

export interface AgentCatalog {
  findProducts(query: string, sku?: string | null): Promise<Product[]>
  getProduct(id: string): Promise<Product | null>
  findCustomers(query: string): Promise<Array<{ id: string; name: string }>>
  paymentMethods(): Promise<Array<{ code: string; label: string }>>
  quote(product: Product, qty: number, unit: string | null, customerId: string | null): Promise<{
    unit_name: string; price: number; factor: number; currency: string
  }>
  /** Hybrid retrieval (vectors + text). Without it, findProducts() results are ranked in memory. */
  searchProducts?(query: string): Promise<{ docs: RetrievedDoc[]; brands: Set<string> }>
  /** Live rows (stock) for several products at once. */
  getProducts?(ids: string[]): Promise<Product[]>
}
const normalize = (value: string) => value.normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase()

/** Text sent to the matcher: the interpreter keeps brand and attributes in `query`; add them if it split them out. */
export const matchQuery = (item: Interpretation['items'][number]) => {
  // The interpreter sometimes leaves the quantity at the start ("dos cuadernos markin…"): it is not
  // a product word, and keeping it lowers the match. Same rule as process 2 (grounding.ts).
  const query = descriptionWithoutQuantity(item.query.trim()).trim()
  const extra = [item.brand, ...(item.attributes || [])]
    .filter((value): value is string => Boolean(value?.trim()))
    .filter(value => !normalize(query).includes(normalize(value)))
  return [query, ...extra].join(' ').slice(0, 300)
}

export type ProductMatch = { decision: MatchDecision; products: Map<string, Product> }

/** Retrieves candidates, decides with exact attributes and the line's context (type, features, brand), and loads their live rows. */
export const makeProductMatcher = (catalog: AgentCatalog) => async (rawQuery: string): Promise<ProductMatch> => {
  const query = applyConventions(rawQuery)
  let decision: MatchDecision
  let found: Product[] = []
  if (catalog.searchProducts) {
    const { docs, brands } = await catalog.searchProducts(query)
    decision = decideMatch(query, docs, brands)
  } else {
    found = await catalog.findProducts(query, null)
    const docs = found.map(p => ({ id: p.id, name: p.name, brand: p.brand, sku: p.sku, category: null }))
    decision = decideMatch(query, docs, brandVocabulary(docs))
  }
  const ids = [...new Set([...decision.ranked.slice(0, 6), ...closestCandidates(decision.ranked).slice(0, 6)].map(c => c.doc.id))]
  const live = found.length ? found.filter(p => ids.includes(p.id))
    : catalog.getProducts ? await catalog.getProducts(ids)
      : (await Promise.all(ids.map(id => catalog.getProduct(id)))).filter((p): p is Product => Boolean(p))
  return { decision, products: new Map(live.map(p => [p.id, p])) }
}
