import { defineEventHandler } from 'h3'

import { signOutCurrentSession } from '../../utils/auth'

// Closes this terminal only. Cookies are cleared even when the provider does not confirm the revocation;
// `revoked: false` tells the client the session may still be renewable until it expires.
export default defineEventHandler(async (event) => {
  const { revoked, reason } = await signOutCurrentSession(event)
  return { ok: true, revoked, reason }
})
