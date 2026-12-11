import { createError, readBody } from 'h3'

import { defineApiHandler } from '../../../../../core/server/shared/http/defineApiHandler'
import { getSupabaseAdminClient } from '../../../../../core/server/utils/supabase'
import { saveRow } from '../../infrastructure/schoolDb'

// Creates or updates (with `id`) a grade. Owner or manager (school_lists.edit).
export default defineApiHandler({ permission: 'school_lists.edit' }, async ({ event, tenantId }) => {
  const supabase = getSupabaseAdminClient()
  const body = await readBody<Record<string, unknown> | null>(event)
  if (!body?.institution_id || !body?.name) throw createError({ statusCode: 400, statusMessage: 'institution_id y name son requeridos' })
  return saveRow(supabase, 'pap_grades', tenantId, body.id, {
    institution_id: body.institution_id,
    name: String(body.name).trim(),
    level: body.level || 'primaria',
    sort_order: Number(body.sort_order) || 0,
    active: body.active !== false
  })
})
