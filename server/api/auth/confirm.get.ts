import { defineEventHandler, getQuery, sendRedirect } from 'h3'

import { setAuthCookies } from '../../utils/auth'
import { makeSupabaseAuthRepository } from '../../modules/auth/infra/supabaseAuthRepository'

// Public (F2): invitation and recovery links land here. The token is exchanged on the server, the session goes to the
// usual cookies and the person sets a password. A used, expired or forged link goes back to the login page.
export default defineEventHandler(async (event) => {
  const { token_hash: tokenHash, type } = getQuery(event)
  if (typeof tokenHash === 'string' && tokenHash && (type === 'invite' || type === 'recovery')) {
    const outcome = await makeSupabaseAuthRepository().verifyEmailLink(tokenHash, type)
    if (outcome.status === 'ok') {
      setAuthCookies(event, outcome.value.session)
      return sendRedirect(event, '/cuenta/clave')
    }
  }
  return sendRedirect(event, '/login?enlace=invalido')
})
