import { createError, defineEventHandler, getRequestURL, readBody } from 'h3'
import { z } from 'zod'
import { requireOwner } from '../../utils/auth'
import { createUser, makeSupabaseAdminRepository } from '../../contexts/identity'

const inputSchema = z.object({
  email: z.string().trim().toLowerCase().max(254).pipe(z.email()),
  full_name: z.string().trim().optional(),
  role: z.enum(['owner', 'manager', 'cashier']).default('cashier')
})

export default defineEventHandler(async (event) => {
  await requireOwner(event)
  const input = inputSchema.safeParse(await readBody(event))
  if (!input.success) throw createError({ statusCode: 400, statusMessage: 'Ingresa un correo válido y selecciona un rol válido' })
  return await createUser(makeSupabaseAdminRepository(), event.context.tenantId!, input.data, getRequestURL(event).origin)
})
