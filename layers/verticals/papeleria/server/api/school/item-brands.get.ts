import { createError, getQuery } from 'h3'

import { defineApiHandler } from '../../../../../core/server/shared/http/defineApiHandler'
import { getSupabaseAdminClient } from '../../../../../core/server/utils/supabase'
import { unwrap } from '../../infrastructure/schoolDb'

type BrandRow = { id: string; item_id: string; brand: string; is_default: boolean | null; product_id: string | null; products: { name: string } | null }

// The brands of a list item, with the linked product's name. Any member reads (school_lists.view).
export default defineApiHandler({ permission: 'school_lists.view' }, async ({ event, tenantId }) => {
  const supabase = getSupabaseAdminClient()
  const query = getQuery(event)
  if (!query.item_id) throw createError({ statusCode: 400, statusMessage: 'item_id requerido' })
  const data = unwrap(await supabase.from('pap_list_item_brands')
    .select('id, item_id, brand, is_default, product_id, products(name, sale_price)')
    .eq('tenant_id', tenantId).eq('item_id', query.item_id).order('brand')
    .overrideTypes<BrandRow[], { merge: false }>())
  return (data || []).map((b) => ({
    id: b.id,
    item_id: b.item_id,
    brand: b.brand,
    is_default: b.is_default,
    product_id: b.product_id,
    product_name: b.products?.name || null
  }))
})
