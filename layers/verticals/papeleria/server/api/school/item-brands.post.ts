import { createError, readBody } from 'h3'

import { defineApiHandler } from '../../../../../core/server/shared/http/defineApiHandler'
import { getSupabaseAdminClient } from '../../../../../core/server/utils/supabase'
import { saveRow } from '../../infrastructure/schoolDb'

// Creates or updates (with `id`) a brand of a list item, linked to a product. Owner or manager (school_lists.edit).
export default defineApiHandler({ permission: 'school_lists.edit' }, async ({ event, tenantId }) => {
  const supabase = getSupabaseAdminClient()
  const body = await readBody<Record<string, unknown> | null>(event)
  if (!body?.item_id || !body?.product_id || !body?.brand) {
    throw createError({ statusCode: 400, statusMessage: 'item_id, product_id y brand son requeridos' })
  }
  return saveRow(supabase, 'pap_list_item_brands', tenantId, body.id, {
    item_id: body.item_id,
    product_id: body.product_id,
    brand: String(body.brand).trim()
  })
})
