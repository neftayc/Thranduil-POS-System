import { defineEventHandler } from 'h3'

import { getSessionContext, requireSession, sessionView } from '../../utils/auth'

// Account route: answers before a business is selected (tenantId and role null, `tenants` to choose from).
export default defineEventHandler(async (event) => {
  const { user } = await requireSession(event)
  return sessionView(user, await getSessionContext(event))
})
