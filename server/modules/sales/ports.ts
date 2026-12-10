export type SalesPageResult = {
  products: any[]
  conversions: any[]
  paymentMethods: any[]
  customers: any[]
  customerGroups: any[]
  salesHistory: any[]
}

export type SalesRepository = {
  getPage(): Promise<SalesPageResult>
  listHeld(): Promise<{ orders: any[] }>
}

