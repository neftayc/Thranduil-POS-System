// Public API of the catalog context (F3). Other contexts, routes and tests import only from here.
export { categoryCode, categoryName } from './domain/Category'
export { kitComposition, productData } from './domain/Product'
export type { ComponentCandidate, ItemKind, KitComponent, ProductData, ProductInput } from './domain/Product'
export { generateSku, normalizeSku } from './domain/Sku'
export { UnitCatalog } from './domain/UnitCatalog'
export type { Unit } from './domain/UnitCatalog'
export { buildConversions, factorFor } from './domain/UnitConversion'
export type { UnitConversion } from './domain/UnitConversion'
