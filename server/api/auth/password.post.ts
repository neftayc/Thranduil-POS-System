import { createError, defineEventHandler, readBody } from 'h3'

import { requireSession } from '../../utils/auth'
import { makeSupabaseAuthRepository } from '../../modules/auth/infra/supabaseAuthRepository'

// Account route (F2): the signed-in person sets a new password, after an invitation or recovery link or at any time.
export default defineEventHandler(async (event) => {
  const { accessToken } = await requireSession(event)
  const body = (await readBody(event).catch(() => null)) as { password?: unknown } | null
  const password = typeof body?.password === 'string' ? body.password : ''
  if (password.length < 6) throw createError({ statusCode: 400, statusMessage: 'La contraseña necesita al menos 6 caracteres' })
  const outcome = await makeSupabaseAuthRepository().updatePassword(accessToken, password)
  if (outcome.status === 'unavailable') throw createError({ statusCode: 503, statusMessage: 'Servicio de autenticación no disponible' })
  if (outcome.status !== 'ok') throw createError({ statusCode: 400, statusMessage: outcome.reason })
  return { ok: true }
})
