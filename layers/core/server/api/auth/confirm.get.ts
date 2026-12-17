import { defineEventHandler, getQuery, sendRedirect, setResponseHeader } from 'h3'

import { setAuthCookies } from '../../utils/auth'
import { makeSupabaseAuthRepository } from '../../contexts/identity'

// Existing invitation URLs remain usable and require a click before exchanging the token.
export default defineEventHandler(async (event) => {
  setResponseHeader(event, 'Cache-Control', 'no-store')
  setResponseHeader(event, 'Referrer-Policy', 'no-referrer')
  const { token_hash: tokenHash, type } = getQuery(event)
  if (typeof tokenHash === 'string' && tokenHash) {
    if (type === 'invite') {
      return sendRedirect(event, `/cuenta/invitacion#${new URLSearchParams({ token_hash: tokenHash, type })}`)
    }
    if (type !== 'recovery') return sendRedirect(event, '/login?enlace=invalido')
    const outcome = await makeSupabaseAuthRepository().verifyEmailLink(tokenHash, type)
    if (outcome.status === 'ok') {
      setAuthCookies(event, outcome.value.session)
      return sendRedirect(event, '/cuenta/clave')
    }
  }
  return sendRedirect(event, '/login?enlace=invalido')
})
