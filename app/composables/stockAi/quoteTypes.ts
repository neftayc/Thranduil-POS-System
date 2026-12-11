// Types of the supplier quotes screen (F9-T9).

export type QuoteSummary = {
  id: string
  supplier_id: string
  supplier_name: string
  min_required_units: number
  status: string
  notes: string | null
  total_items: number
  total_units: number
  total_cost: number
  created_at: string
}

export type UnitOption = {
  unit_name: string
  factor_to_base: number
}

export type QuoteItem = {
  id: string
  product_id: string
  name: string
  brand: string | null
  sku: string | null
  category: string | null
  base_unit: string
  unit_name: string
  presentation_options: UnitOption[]
  qty: number
  suggested_qty: number
  cost_unit: number
  line_total: number
  stock_on_hand: number
}

export type QuoteDetail = {
  id: string
  supplier_id: string
  supplier_name: string
  min_required_units: number
  status: string
  notes: string | null
  total_items: number
  total_units: number
  total_cost: number
  created_at: string
}

export type OriginalState = {
  qty: number
  unit_name: string
}

export type PendingUnitChange = {
  item_id: string
  item_name: string
  previous_unit: string
  next_unit: string
  previous_factor: number
  next_factor: number
  current_base_qty: number
  missing_base_qty: number
  adjusted_base_qty: number
  adjusted_presentation_qty: number
}

export type BrandCheckMatch = {
  id: string
  sku: string | null
  name: string
  brand: string | null
  unit: string
  stock_on_hand: number
  avg_cost: number
  sale_price: number
  active: boolean
}

export type BrandCheckResponse = {
  exists: boolean
  requested: {
    name: string
    brand: string | null
  }
  match: BrandCheckMatch | null
  matches_count: number
}

export type BrandActionMode = 'append' | 'replace'
