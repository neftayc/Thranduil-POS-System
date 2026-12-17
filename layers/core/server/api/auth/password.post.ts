import { createError, defineEventHandler, readBody } from 'h3'

import { clearAuthCookies, getSessionContext, requireSession, selectTenant } from '../../utils/auth'
import { makeSupabaseAuthRepository } from '../../contexts/identity'

// Account route (F2): the signed-in person sets a new password, after an invitation or recovery link or at any time.
export default defineEventHandler(async (event) => {
  const { accessToken } = await requireSession(event)
  const body = (await readBody(event).catch(() => null)) as { password?: unknown } | null
  const password = typeof body?.password === 'string' ? body.password : ''
  if (password.length < 6) throw createError({ statusCode: 400, statusMessage: 'La contraseña necesita al menos 6 caracteres' })
  const before = await getSessionContext(event)
  const repo = makeSupabaseAuthRepository()
  const outcome = await repo.updatePassword(accessToken, password)
  if (outcome.status === 'unavailable') throw createError({ statusCode: 503, statusMessage: 'Servicio de autenticación no disponible' })
  if (outcome.status !== 'ok') throw createError({ statusCode: 400, statusMessage: outcome.reason })

  if (before.passwordSetupRequired && !before.tenantId) {
    // The access token from the invitation has no tenant claim. Issue one before opening the dashboard.
    const after = await repo.resolveContext(accessToken)
    if (after.status === 'ok' && after.context.tenants.length > 1) return { ok: true }
    const tenant = after.status === 'ok' ? after.context.tenants[0] : undefined
    if (tenant) {
      const selected = await selectTenant(event, tenant.id).catch(() => null)
      if (selected?.tenantId === tenant.id) return { ok: true }
    }
    clearAuthCookies(event)
    return { ok: true, signInRequired: true }
  }
  return { ok: true }
})
