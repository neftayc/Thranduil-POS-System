import { createError, readBody } from 'h3'

import { defineApiHandler } from '../../../../../core/server/shared/http/defineApiHandler'
import { getSupabaseAdminClient } from '../../../../../core/server/utils/supabase'
import { saveRow } from '../../infrastructure/schoolDb'

// Creates or updates (with `id`) an institution. Owner or manager (school_lists.edit).
export default defineApiHandler({ permission: 'school_lists.edit' }, async ({ event, tenantId }) => {
  const supabase = getSupabaseAdminClient()
  const body = await readBody<Record<string, unknown> | null>(event)
  if (!body?.name) throw createError({ statusCode: 400, statusMessage: 'Nombre es requerido' })
  return saveRow(supabase, 'pap_institutions', tenantId, body.id, {
    name: String(body.name).trim(),
    short_name: body.short_name ? String(body.short_name).trim() : null,
    active: body.active !== false
  })
})
