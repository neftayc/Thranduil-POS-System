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

  // No default role: without a confirmed role the session is not handed to the browser.
  const role = await repo.resolveRole(session.access_token)
  if (role.status === 'ok') {
    return { session, user, role: role.role }
  }

  await repo.revokeSession(session.access_token).catch(() => null)

  if (role.status === 'missing') {
    throw createError({ statusCode: 403, statusMessage: 'Usuario sin rol asignado' })
  }
  throw createError({ statusCode: 503, statusMessage: 'No se pudo comprobar el rol. Intenta de nuevo.' })
}
