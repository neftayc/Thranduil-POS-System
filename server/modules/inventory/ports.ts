export type InventoryCountSession = {
  id: string
  code: string
  status: string
  notes?: string | null
  opened_at?: string | null
}

export type InventoryCountItem = {
  id: string
  session_id: string
  product_id: string
  stock_system: number
  counted: number
  non_sellable: number
  stock_final: number
  delta_qty: number
  avg_cost: number
  reason: string | null
  reconfirmed: boolean | null
  applied: boolean | null
  applied_at: string | null
  updated_at: string | null
}

export type ProductCatalogRow = {
  id: string
  sku: string | null
  name: string
  brand: string | null
  unit: string | null
  stock_on_hand: number | null
  min_stock: number | null
  avg_cost: number | null
  sale_price: number | null
  active: boolean | null
}

export type InventoryPageResult = {
  products: ProductCatalogRow[]
  session: InventoryCountSession | null
  sessionItems: InventoryCountItem[]
}

export type InventoryRepository = {
  getPage(): Promise<InventoryPageResult>
}
