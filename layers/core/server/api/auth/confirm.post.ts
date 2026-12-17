import { createError, defineEventHandler, getHeader, readBody, setResponseHeader } from 'h3'

import { makeSupabaseAuthRepository } from '../../contexts/identity'
import { setAuthCookies } from '../../utils/auth'

export default defineEventHandler(async (event) => {
  setResponseHeader(event, 'Cache-Control', 'no-store')
  if (getHeader(event, 'content-type')?.split(';')[0] !== 'application/json') {
    throw createError({ statusCode: 415, statusMessage: 'La confirmación requiere una solicitud JSON' })
  }
  const body = await readBody<{ tokenHash?: unknown }>(event)
  if (typeof body?.tokenHash !== 'string' || !body.tokenHash) {
    throw createError({ statusCode: 400, statusMessage: 'El enlace de invitación no es válido' })
  }

  const outcome = await makeSupabaseAuthRepository().verifyEmailLink(body.tokenHash, 'invite')
  if (outcome.status === 'unavailable') {
    throw createError({ statusCode: 503, statusMessage: 'No se pudo verificar la invitación. Intenta de nuevo.' })
  }
  if (outcome.status !== 'ok') {
    throw createError({ statusCode: 400, statusMessage: 'La invitación venció o ya se usó' })
  }
  setAuthCookies(event, outcome.value.session)
  return { ok: true }
})
