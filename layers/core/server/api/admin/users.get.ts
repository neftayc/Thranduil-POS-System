import { defineEventHandler } from 'h3'
import { requireOwner } from '../../utils/auth'

import { listUsers, makeSupabaseAdminRepository } from '../../contexts/identity'

export default defineEventHandler(async (event) => {
  await requireOwner(event)
  const repo = makeSupabaseAdminRepository()
  return await listUsers(repo, event.context.tenantId!)
})
