export type SalesPageResult = {
  products: any[]
  conversions: any[]
  paymentMethods: any[]
  customers: any[]
  customerGroups: any[]
  salesHistory: any[]
}

export type HoldOrderItem = {
  product_id: string
  qty: number
  unit_name: string
  price_unit: number
}

export type HoldOrderInput = {
  customer_id: string | null
  payment_method: string | null
  notes: string | null
  items: HoldOrderItem[]
}

export type SalesRepository = {
  getPage(): Promise<SalesPageResult>
  holdOrder(input: HoldOrderInput): Promise<{ ok: true; orderId: any }>
  listHeld(): Promise<{ orders: any[] }>
  deleteHeld(orderId: string): Promise<{ ok: true }>
  payHeld(orderId: string, payment_method: string | null): Promise<{ ok: true; saleId: any }>
}

