import { createError, getQuery } from 'h3'

import { defineApiHandler } from '../../../../../core/server/shared/http/defineApiHandler'
import { getSupabaseAdminClient } from '../../../../../core/server/utils/supabase'
import { unwrap } from '../../infrastructure/schoolDb'

// The grades of an institution of the business. Any member reads (school_lists.view).
export default defineApiHandler({ permission: 'school_lists.view' }, async ({ event, tenantId }) => {
  const supabase = getSupabaseAdminClient()
  const query = getQuery(event)
  if (!query.institution_id) throw createError({ statusCode: 400, statusMessage: 'institution_id requerido' })
  return unwrap(await supabase.from('pap_grades').select('id, institution_id, level, name, sort_order, active')
    .eq('tenant_id', tenantId).eq('institution_id', query.institution_id).order('sort_order'))
})
