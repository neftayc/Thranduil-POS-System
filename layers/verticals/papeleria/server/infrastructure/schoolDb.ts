import { createError } from 'h3'

import type { getSupabaseAdminClient } from '../../../../core/server/utils/supabase'

type Result<T> = { data: T; error: { message: string } | null }
type AdminClient = ReturnType<typeof getSupabaseAdminClient>

/** The row(s) of a Supabase call, or a 500 with the database message (as the school routes always answered). */
export const unwrap = <T>({ data, error }: Result<T>): T => {
  if (error) throw createError({ statusCode: 500, statusMessage: error.message })
  return data
}

/**
 * Updates the business's row `id` or, without one, inserts it in the business. The admin client sees every
 * business, so the update names the tenant and the insert sets it (F7-T12).
 */
export const saveRow = async (supabase: AdminClient, table: string, tenantId: string, id: unknown, payload: Record<string, unknown>) =>
  unwrap(id
    ? await supabase.from(table).update(payload).eq('tenant_id', tenantId).eq('id', id).select().single()
    : await supabase.from(table).insert({ ...payload, tenant_id: tenantId }).select().single())
