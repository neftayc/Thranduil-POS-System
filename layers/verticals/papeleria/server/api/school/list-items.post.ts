import { createError, readBody } from 'h3'

import { defineApiHandler } from '../../../../../core/server/shared/http/defineApiHandler'
import { getSupabaseAdminClient } from '../../../../../core/server/utils/supabase'
import { saveRow } from '../../infrastructure/schoolDb'

// Creates or updates (with `id`) a list item. Owner or manager (school_lists.edit).
export default defineApiHandler({ permission: 'school_lists.edit' }, async ({ event, tenantId }) => {
  const supabase = getSupabaseAdminClient()
  const body = await readBody<Record<string, unknown> | null>(event)
  if (!body?.list_id || !body?.item_description) {
    throw createError({ statusCode: 400, statusMessage: 'list_id e item_description son requeridos' })
  }
  return saveRow(supabase, 'pap_list_items', tenantId, body.id, {
    list_id: body.list_id,
    item_description: String(body.item_description).trim(),
    qty: Number(body.qty) || 1,
    notes: body.notes || null,
    sort_order: Number(body.sort_order) || 0
  })
})
