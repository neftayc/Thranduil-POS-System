import { defineEventHandler, readBody, createError } from 'h3'

import { requireRole } from '../../utils/auth'
import { saveSupplier, makeSupabaseSuppliersRepository } from '../../contexts/suppliers'

type Body = {
  id?: string
  name?: string
  phone?: string | null
  email?: string | null
  address?: string | null
  notes?: string | null
}

export default defineEventHandler(async (event) => {
  // S12: suppliers.edit (§10.1) → owner or manager.
  const { accessToken } = await requireRole(event, ['owner', 'manager'])
  const repo = makeSupabaseSuppliersRepository(accessToken)

  const body = (await readBody(event)) as Body
  try {
    return await saveSupplier(repo, {
      id: String(body?.id || '').trim() || undefined,
      name: String(body?.name || '').trim(),
      phone: body?.phone ? String(body.phone).trim() : null,
      email: body?.email ? String(body.email).trim() : null,
      address: body?.address ? String(body.address).trim() : null,
      notes: body?.notes ? String(body.notes).trim() : null
    })
  } catch (caught) {
    const err = caught as { statusCode?: number; message?: string }
    if (err?.statusCode) throw err
    throw createError({ statusCode: 500, statusMessage: err?.message || 'Error inesperado' })
  }
})
