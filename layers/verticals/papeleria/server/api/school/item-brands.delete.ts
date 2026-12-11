import { createError, getQuery } from 'h3'

import { defineApiHandler } from '../../../../../core/server/shared/http/defineApiHandler'
import { getSupabaseAdminClient } from '../../../../../core/server/utils/supabase'
import { unwrap } from '../../infrastructure/schoolDb'

// ?id= removes one brand; ?item_id= removes every brand of an item (full replacement). Owner or manager.
export default defineApiHandler({ permission: 'school_lists.edit' }, async ({ event, tenantId }) => {
  const supabase = getSupabaseAdminClient()
  const query = getQuery(event)
  const table = supabase.from('pap_list_item_brands')
  if (query.item_id) {
    unwrap(await table.delete().eq('tenant_id', tenantId).eq('item_id', query.item_id))
    return { success: true }
  }
  if (!query.id) throw createError({ statusCode: 400, statusMessage: 'id o item_id requerido' })
  unwrap(await table.delete().eq('tenant_id', tenantId).eq('id', query.id))
  return { success: true }
})
