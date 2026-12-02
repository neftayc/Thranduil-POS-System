import { createError } from 'h3'

import type { AuthRepository, SignInResult } from '../ports'

export const signIn = async (
  repo: AuthRepository,
  input: { email: string; password: string }
): Promise<SignInResult> => {
  const email = String(input?.email || '').trim()
  const password = String(input?.password || '')

  if (!email || !password) {
    throw createError({ statusCode: 400, statusMessage: 'Datos incompletos' })
  }

  const { session, user } = await repo.signIn(email, password)

  // Without an active membership the session is not handed to the browser. With several and none selected yet,
  // it is: the person picks a business next (context.tenantId is null).
  const resolved = await repo.resolveContext(session.access_token)
  if (resolved.status === 'ok' && resolved.context.tenants.length) {
    return { session, user, context: resolved.context }
  }

  await repo.revokeSession(session.access_token).catch(() => null)

  if (resolved.status === 'ok') {
    throw createError({ statusCode: 403, statusMessage: 'Usuario sin acceso a ningún negocio' })
  }
  throw createError({ statusCode: 503, statusMessage: 'No se pudo comprobar el rol. Intenta de nuevo.' })
}
