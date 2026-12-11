import { defineEventHandler, getRequestURL, readBody } from 'h3'
import { requireOwner } from '../../utils/auth'
import { createUser, makeSupabaseAdminRepository } from '../../contexts/identity'

type Body = {
  email: string
  password?: string
  full_name?: string
  role?: 'owner' | 'manager' | 'cashier'
}

export default defineEventHandler(async (event) => {
  await requireOwner(event)
  const repo = makeSupabaseAdminRepository()
  const body = (await readBody(event)) as Body
  return await createUser(repo, event.context.tenantId!, body, `${getRequestURL(event).origin}/api/auth/confirm`)
})
