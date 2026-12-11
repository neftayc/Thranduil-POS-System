export type ProductProfitabilityStatus = 'ganancia' | 'capital_recuperado' | 'perdida' | 'sin_movimiento'

export type ProductProfitabilityItem = {
  product_id: string
  sku: string | null
  name: string
  brand: string | null
  category_name: string | null
  unit: string
  active: boolean
  stock_on_hand: number
  avg_cost: number
  purchase_total: number
  purchase_qty: number
  sales_recorded_total: number
  sales_recorded_qty: number
  sales_from_adjustment_total: number
  sales_from_adjustment_qty: number
  sales_total: number
  sales_qty: number
  balance: number
  margin_pct: number | null
  capital_recovered_pct: number
  inventory_value: number
  capital_pending: number
  capital_pending_after_stock: number
  capital_covered_with_stock: boolean
  status: ProductProfitabilityStatus
  last_purchase_at: string | null
  last_sale_at: string | null
  last_adjustment_at: string | null
}

export type CategoryProfitabilitySummary = {
  category: string
  total_products: number
  purchases_total: number
  sales_total: number
  balance_total: number
  inventory_value_total: number
  capital_pending_total: number
  profitable: number
  breakeven: number
  loss: number
  no_movement: number
}

const TEXT_KEYS = new Set(['product_id', 'sku', 'name', 'brand', 'category', 'category_name', 'unit', 'status',
  'last_purchase_at', 'last_sale_at', 'last_adjustment_at'])

/** Numeric strings (Postgres numeric) to numbers; text fields stay as they are. */
export const toNumbers = (row: Record<string, unknown>) =>
  Object.fromEntries(Object.entries(row).map(([k, v]) => [k, typeof v === 'string' && !TEXT_KEYS.has(k) ? Number(v) : v]))

export const formatQty = (value: unknown) => formatNumber(value, { maxDecimals: 3 })

export const statusLabel = (status: ProductProfitabilityStatus) => {
  if (status === 'ganancia') return 'Ganancia'
  if (status === 'capital_recuperado') return 'Capital recuperado'
  if (status === 'perdida') return 'En perdida'
  return 'Sin movimiento'
}

export const statusClass = (status: ProductProfitabilityStatus) => {
  if (status === 'ganancia') return 'bg-emerald-50 text-emerald-700 border-emerald-200'
  if (status === 'capital_recuperado') return 'bg-blue-50 text-blue-700 border-blue-200'
  if (status === 'perdida') return 'bg-rose-50 text-rose-700 border-rose-200'
  return 'bg-slate-100 text-slate-600 border-slate-200'
}
