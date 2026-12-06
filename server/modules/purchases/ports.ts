export type PurchasesPageResult = {
  uomCatalog: any[]
  suppliers: any[]
  products: any[]
  conversions: any[]
  history: any[]
}

export type PurchasesRepository = {
  getPage(): Promise<PurchasesPageResult>
}
