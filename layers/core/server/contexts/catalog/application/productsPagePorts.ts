export type UnitCatalogItem = { code: string; label: string }
export type ProductCategoryItem = { id: string; code: string; name: string }
export type ProductCatalogItem = Record<string, unknown>

export type ProductsPageResult = {
  units: UnitCatalogItem[]
  categories: ProductCategoryItem[]
  products: ProductCatalogItem[]
}

export type ProductsRepository = {
  getPage(): Promise<ProductsPageResult>
}
