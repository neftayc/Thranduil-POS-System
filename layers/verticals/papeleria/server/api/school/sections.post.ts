import { createError, readBody } from 'h3'

import { defineApiHandler } from '../../../../../core/server/shared/http/defineApiHandler'
import { getSupabaseAdminClient } from '../../../../../core/server/utils/supabase'
import { saveRow } from '../../infrastructure/schoolDb'

// Creates or updates (with `id`) a section; its name is stored in upper case. Owner or manager (school_lists.edit).
export default defineApiHandler({ permission: 'school_lists.edit' }, async ({ event, tenantId }) => {
  const supabase = getSupabaseAdminClient()
  const body = await readBody<Record<string, unknown> | null>(event)
  if (!body?.grade_id || !body?.name) throw createError({ statusCode: 400, statusMessage: 'grade_id y name son requeridos' })
  return saveRow(supabase, 'pap_sections', tenantId, body.id, {
    grade_id: body.grade_id,
    name: String(body.name).trim().toUpperCase(),
    active: body.active !== false
  })
})
