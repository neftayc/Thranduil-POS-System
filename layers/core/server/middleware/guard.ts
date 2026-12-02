import { createError, defineEventHandler } from 'h3'

import { isAccountApiPath, isApiPath, isGuardEnforced, isPublicApiPath, normalizeApiPath } from '../shared/http/guardPolicy'
import { getSessionContext, getUserRole, requireSession } from '../../../../server/utils/auth'

// Global guard for /api/** (architecture §10, F1-T13): secure by default.
// - Pages and assets (/, /_nuxt, ...) are not touched.
// - The explicit allow-list (guardPolicy.ts) skips the guard: those routes verify their own credential.
// - Everything else, including paths that match no route, needs a session verified by server/utils/auth.ts and,
//   except the account routes, a selected business (F2).
//   Unknown /api paths answer 401 without a session, so nobody can tell which routes exist; with a session
//   they reach the catch-all (server/api/[...].ts) and answer 404.
// - The verified identity is the one cached in event.context by requireSession: routes calling requireRole
//   afterwards reuse it, with no second round trip to the identity provider.
// - GUARD_ENFORCE=false is the emergency switch: it logs what would be rejected and lets the request through.
// Existing routes keep their own checks; the guard is an additional layer.
export default defineEventHandler(async (event) => {
  const path = normalizeApiPath(event.path)
  if (!isApiPath(path) || isPublicApiPath(path)) return

  const enforce = isGuardEnforced()
  try {
    const { user } = await requireSession(event)
    event.context.user = user
    // Every other route operates on the selected business: 403 until there is one (account routes excepted).
    if (isAccountApiPath(path)) return
    event.context.role = await getUserRole(event)
    event.context.tenantId = (await getSessionContext(event)).tenantId!
  } catch (caught) {
    const err = caught as { statusCode?: number; statusMessage?: string; message?: string; data?: unknown }
    if (!enforce) {
      console.warn(`[guard] GUARD_ENFORCE=false: ${event.method} ${path} would be rejected (${err?.statusCode ?? 'error'})`)
      return
    }
    // 401/403/503 from the verifier pass through; the data marks who rejected the request.
    if (err?.statusCode) {
      throw createError({ statusCode: err.statusCode, statusMessage: err.statusMessage, data: { source: 'guard' } })
    }
    throw createError({ statusCode: 401, statusMessage: 'Sesión requerida', data: { source: 'guard' } })
  }
})
