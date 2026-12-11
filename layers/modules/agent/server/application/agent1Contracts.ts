/**
 * Shape of a catalog question as the catalog answerer (catalogAnswers.ts) reads it.
 * catalog_query = a question about the catalog ("¿tenemos cuadernos Marking?", "¿cuánto cuesta…?").
 */
export type OrderInterpretation = {
  intent: 'sale' | 'cancel' | 'unsupported' | 'catalog_query'
  items: Array<{
    query: string
    sku: string | null
    quantity: number | null
    unit: string | null
    /** Unit price the seller dictated, or null. */
    price?: number | null
    product_id: string | null
    // What the order says, separated (optional for callers that do not provide it).
    product?: string | null
    brand?: string | null
    attributes?: string[]
  }>
  payment_method: string | null
  customer_query: string | null
  question: string | null
}
