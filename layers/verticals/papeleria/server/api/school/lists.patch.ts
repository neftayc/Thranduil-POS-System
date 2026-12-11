import { createError, readBody } from 'h3'

import { defineApiHandler } from '../../../../../core/server/shared/http/defineApiHandler'
import { getSupabaseAdminClient } from '../../../../../core/server/utils/supabase'
import { unwrap } from '../../infrastructure/schoolDb'

// Switches a list on or off. Owner or manager (school_lists.edit).
export default defineApiHandler({ permission: 'school_lists.edit' }, async ({ event, tenantId }) => {
  const supabase = getSupabaseAdminClient()
  const body = await readBody<Record<string, unknown> | null>(event)
  if (!body?.id) throw createError({ statusCode: 400, statusMessage: 'id requerido' })
  return unwrap(await supabase.from('pap_lists').update({ active: body.active })
    .eq('tenant_id', tenantId).eq('id', body.id).select().single())
})
