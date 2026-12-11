import { createError, getQuery } from 'h3'

import { defineApiHandler } from '../../../../../core/server/shared/http/defineApiHandler'
import { getSupabaseAdminClient } from '../../../../../core/server/utils/supabase'
import { unwrap } from '../../infrastructure/schoolDb'

// Removes a list item (?id=). Owner or manager (school_lists.edit).
export default defineApiHandler({ permission: 'school_lists.edit' }, async ({ event, tenantId }) => {
  const supabase = getSupabaseAdminClient()
  const query = getQuery(event)
  if (!query.id) throw createError({ statusCode: 400, statusMessage: 'id requerido' })
  unwrap(await supabase.from('pap_list_items').delete().eq('tenant_id', tenantId).eq('id', query.id))
  return { success: true }
})
