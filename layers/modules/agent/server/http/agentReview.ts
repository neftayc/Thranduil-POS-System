import { join } from 'node:path'
import { createError, setHeader, type H3Event } from 'h3'
import { getUserIdFromAccessToken, getUserRole, requireAccessToken } from '../../../../core/server/utils/auth'
import { getSupabaseUserClient } from '../../../../core/server/utils/supabase'
import { getAgentModes } from './agent'
import { makeDrizzleAgentStore } from '../infrastructure/drizzleAgentStore'
import { makeFileAgentStore } from '../infrastructure/fileAgentStore'
import { makeSupabaseAgentCatalog } from '../infrastructure/supabaseAgentCatalog'
import { makeDomainSaleExecutor } from '../infrastructure/domainSaleExecutor'
import { makeStockHolds } from '../infrastructure/stockHolds'
import { makeAgentQuote } from '../infrastructure/agentQuote'
import { memoizeByKey } from '../application/runtimeModes'
import {
  makeReviewDesk, ReviewConflictError, ReviewInvalidError, ReviewNotFoundError, ReviewPendingError, type Reviewer
} from '../application/reviewDesk'

export const REVIEWER_ROLES = new Set(['owner', 'manager'])

/** Owner or manager with their normal POS login (Supabase Auth, RPC user_role). */
export const requireReviewer = async (event: H3Event): Promise<Reviewer & { accessToken: string }> => {
  setHeader(event, 'Cache-Control', 'no-store')
  const role = await getUserRole(event)
  if (!REVIEWER_ROLES.has(role)) throw createError({ statusCode: 403, statusMessage: 'Solo el propietario o el encargado pueden revisar ventas por confirmar.' })
  return { id: await getUserIdFromAccessToken(event), role, accessToken: await requireAccessToken(event) }
}

// Read-only catalog (no embeddings, no background indexing): only facts to verify the resolution.
const catalogFor = memoizeByKey(tenantId => makeSupabaseAgentCatalog({ tenantId }))

/**
 * Same store as the sales agent (dry-run keeps its own folder) and the same executor (create_sale),
 * but registering with the REVIEWER's token: a price ≠ list needs owner/manager in create_sale.
 */
export const getReviewDesk = (event: H3Event, { id, role, accessToken }: Reviewer & { accessToken: string }) => {
  const config = useRuntimeConfig(event)
  const { dryRun } = getAgentModes(event)
  const dir = String(config.posAgentStorageDir)
  // The reviewer's business (F8-T5): the desk only sees and registers that business's operations.
  const tenantId = event.context.tenantId!
  const tenant = async () => tenantId
  return {
    dryRun,
    ttlHours: Number(config.posAgentReviewTtlHours || 48),
    desk: makeReviewDesk({
      store: dryRun ? makeFileAgentStore(join(dir, 'dry-run')) : makeDrizzleAgentStore(tenant),
      holds: makeStockHolds(async () => ({ tenantId, userId: id }), { dryRun }),
      catalog: { ...catalogFor(tenantId), quote: makeAgentQuote(id, tenant) },
      dryRun,
      reviewTtlMs: Number(config.posAgentReviewTtlHours || 48) * 60 * 60 * 1000,
      // In dry-run the desk never calls execute; this is a second barrier.
      execute: dryRun
        ? async () => { throw new Error('Modo de solo validación (POS_AGENT_DRY_RUN): no se registran ventas.') }
        : makeDomainSaleExecutor({ user: { id, role }, authorize: async () => accessToken, tenantId: tenant })
    })
  }
}

/** Names of the sellers (profiles.full_name), read with the reviewer's own token. */
export const sellerNames = async (accessToken: string, ids: string[]) => {
  const names = new Map<string, string>()
  if (!ids.length) return names
  try {
    const { data } = await getSupabaseUserClient(accessToken).from('profiles').select('id, full_name').in('id', [...new Set(ids)])
    for (const row of (data || []) as Array<{ id: string; full_name: string | null }>) if (row.full_name) names.set(row.id, row.full_name)
  } catch { /* names are optional: the ids are shown instead */ }
  return names
}

/** Maps the desk's errors to HTTP answers with a Spanish message. */
export const reviewHttpError = (error: unknown) => {
  if (error instanceof ReviewNotFoundError) return createError({ statusCode: 404, statusMessage: error.message })
  if (error instanceof ReviewInvalidError) return createError({ statusCode: 422, statusMessage: 'La venta no pasó la verificación.', data: { errors: error.errors, changes: error.changes, changes_token: error.changesToken } })
  if (error instanceof ReviewPendingError) return createError({ statusCode: 409, statusMessage: error.message, data: { pending: true } })
  if (error instanceof ReviewConflictError) return createError({ statusCode: 409, statusMessage: error.message })
  if ((error as { statusCode?: unknown } | null)?.statusCode) return error as Error
  console.error('[revisión de ventas]', error)
  return createError({ statusCode: 500, statusMessage: 'No se pudo completar la revisión. No se registró nada nuevo.' })
}

export const isOperationId = (value: unknown) => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)
