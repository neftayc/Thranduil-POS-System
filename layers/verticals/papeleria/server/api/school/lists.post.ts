import { createError, readBody } from 'h3'

import { defineApiHandler } from '../../../../../core/server/shared/http/defineApiHandler'
import { getSupabaseAdminClient } from '../../../../../core/server/utils/supabase'
import { unwrap } from '../../infrastructure/schoolDb'

// Creates a list for an institution, grade and section (this year by default). Owner or manager (school_lists.edit).
export default defineApiHandler({ permission: 'school_lists.edit' }, async ({ event, tenantId }) => {
  const supabase = getSupabaseAdminClient()
  const body = await readBody<Record<string, unknown> | null>(event)
  if (!body?.institution_id || !body?.grade_id || !body?.section_id) {
    throw createError({ statusCode: 400, statusMessage: 'Campos requeridos faltantes' })
  }
  return unwrap(await supabase.from('pap_lists').insert({
    institution_id: body.institution_id,
    grade_id: body.grade_id,
    section_id: body.section_id,
    year: Number(body.year) || new Date().getFullYear(),
    active: body.active !== false,
    notes: body.notes || null,
    tenant_id: tenantId
  }).select().single())
})
