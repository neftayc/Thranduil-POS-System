export type PurchasesPageResult = {
  uomCatalog: any[]
  suppliers: any[]
  products: any[]
  conversions: any[]
  history: any[]
}

export type UpdatePurchaseItemInput = {
  id: string
  qty: number
  unit_name: string
  cost_unit: number
}

export type UpdatePurchaseItemsInput = {
  purchase_id: string
  items: UpdatePurchaseItemInput[]
}

export type PurchasesRepository = {
  getPage(): Promise<PurchasesPageResult>
  updatePurchaseItems(input: UpdatePurchaseItemsInput): Promise<{ ok: true }>
}
