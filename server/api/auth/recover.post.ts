import { createError, defineEventHandler, getRequestURL, readBody } from 'h3'

import { makeSupabaseAuthRepository } from '../../modules/auth/infra/supabaseAuthRepository'

// Public (F2): emails a password recovery link that comes back to /api/auth/confirm. It answers ok whether or not the
// email has an account, so it does not reveal who is registered.
export default defineEventHandler(async (event) => {
  const body = (await readBody(event).catch(() => null)) as { email?: unknown } | null
  const email = typeof body?.email === 'string' ? body.email.trim() : ''
  if (!email) throw createError({ statusCode: 400, statusMessage: 'Correo obligatorio' })
  const outcome = await makeSupabaseAuthRepository().requestRecovery(email, `${getRequestURL(event).origin}/api/auth/confirm`)
  if (outcome.status === 'unavailable') {
    throw createError({ statusCode: 503, statusMessage: 'No se pudo enviar el correo, intenta de nuevo' })
  }
  return { ok: true }
})
