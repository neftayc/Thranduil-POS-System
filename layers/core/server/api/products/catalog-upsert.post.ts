import { catalogUpsertSchema } from '../../../../../shared/schemas/catalog'
import { makeCatalogPorts, saveProduct } from '../../contexts/catalog'
import { defineApiHandler } from '../../shared/http/defineApiHandler'

// GuardarProducto (F3-T8): replaces upsert_product_catalog.
export default defineApiHandler({ permission: 'products.edit', body: catalogUpsertSchema }, ({ body: b, tenantId, uow }) =>
  uow.run((tx) =>
    saveProduct(makeCatalogPorts(tx, tenantId), {
      id: b.p_id,
      sku: b.p_sku,
      name: b.p_name,
      unit: b.p_unit,
      brand: b.p_brand,
      categoryName: b.p_category_name,
      barcode: b.p_barcode,
      active: b.p_active,
      salePrice: b.p_sale_price,
      minStock: b.p_min_stock,
      initialStock: b.p_initial_stock,
      initialCost: b.p_initial_cost,
      itemKind: b.p_item_kind,
      components: b.p_components?.map((c) => ({ productId: c.product_id, qty: c.qty }))
    })
  )
)
