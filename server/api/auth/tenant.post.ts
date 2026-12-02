import { createError, defineEventHandler, readBody } from 'h3'

import { selectTenant, requireSession, sessionView } from '../../utils/auth'

// Selects the business of this terminal's session (D64) and answers like /api/auth/me with the renewed context.
export default defineEventHandler(async (event) => {
  const { user } = await requireSession(event)
  const body = (await readBody(event).catch(() => null)) as { tenantId?: unknown } | null
  const tenantId = typeof body?.tenantId === 'string' ? body.tenantId : ''
  if (!/^[0-9a-f-]{36}$/i.test(tenantId)) throw createError({ statusCode: 400, statusMessage: 'Negocio inválido' })
  return sessionView(user, await selectTenant(event, tenantId))
})
