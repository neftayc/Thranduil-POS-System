import { defineEventHandler, readBody } from 'h3'
import { requireOwner } from '../../utils/auth'
import { updateUserRole, makeSupabaseAdminRepository } from '../../contexts/identity'

type Body = {
  user_id: string
  role: 'owner' | 'manager' | 'cashier'
}

export default defineEventHandler(async (event) => {
  const { userId: currentUserId } = await requireOwner(event)
  const body = (await readBody(event)) as Body
  const repo = makeSupabaseAdminRepository()
  return await updateUserRole(repo, event.context.tenantId!, { currentUserId, user_id: body.user_id, role: body.role })
})
