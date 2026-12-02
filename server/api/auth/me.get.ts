import { defineEventHandler } from 'h3'

import { getUserRole, requireSession } from '../../utils/auth'

export default defineEventHandler(async (event) => {
  const { user } = await requireSession(event)
  const role = await getUserRole(event)

  return {
    user,
    role
  }
})
