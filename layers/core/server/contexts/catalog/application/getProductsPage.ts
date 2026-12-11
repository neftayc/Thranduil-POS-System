import type { ProductsPageResult, ProductsRepository } from './productsPagePorts'

export const getProductsPage = async (repo: ProductsRepository): Promise<ProductsPageResult> => repo.getPage()

