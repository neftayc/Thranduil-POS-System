import { createError, getQuery } from 'h3'

import { defineApiHandler } from '../../../../../core/server/shared/http/defineApiHandler'
import { getSupabaseAdminClient } from '../../../../../core/server/utils/supabase'
import { unwrap } from '../../infrastructure/schoolDb'

// The sections of a grade of the business. Any member reads (school_lists.view).
export default defineApiHandler({ permission: 'school_lists.view' }, async ({ event, tenantId }) => {
  const supabase = getSupabaseAdminClient()
  const query = getQuery(event)
  if (!query.grade_id) throw createError({ statusCode: 400, statusMessage: 'grade_id requerido' })
  return unwrap(await supabase.from('pap_sections').select('id, grade_id, name, active')
    .eq('tenant_id', tenantId).eq('grade_id', query.grade_id).order('name'))
})
