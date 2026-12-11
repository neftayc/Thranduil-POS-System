import { createError, getQuery } from 'h3'

import { defineApiHandler } from '../../../../../core/server/shared/http/defineApiHandler'
import { getSupabaseAdminClient } from '../../../../../core/server/utils/supabase'

// The latest list (or the one of `year`) of an institution, grade and section, with its items. Any member reads.
export default defineApiHandler({ permission: 'school_lists.view' }, async ({ event, tenantId }) => {
  const supabase = getSupabaseAdminClient()
  const query = getQuery(event)
  if (!query.institution_id || !query.grade_id || !query.section_id) {
    throw createError({ statusCode: 400, statusMessage: 'institution_id, grade_id, section_id requeridos' })
  }

  let q = supabase
    .from('pap_lists')
    .select('*')
    .eq('tenant_id', tenantId)
    .eq('institution_id', query.institution_id)
    .eq('grade_id', query.grade_id)
    .eq('section_id', query.section_id)
    .order('year', { ascending: false })
    .limit(1)
  if (query.year) q = q.eq('year', Number(query.year))

  const { data: list } = await q.single()
  if (!list) return { list: null, items: [] }

  const { data: items } = await supabase
    .from('pap_list_items')
    .select('*')
    .eq('tenant_id', tenantId)
    .eq('list_id', list.id)
    .order('sort_order')
  return { list, items: items || [] }
})
