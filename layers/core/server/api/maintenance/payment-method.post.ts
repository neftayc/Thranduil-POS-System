import { defineEventHandler, readBody, createError } from 'h3'

import { requireOwner } from '../../utils/auth'
import { createPaymentMethod, makeSupabaseMaintenanceRepository } from '../../contexts/settings'

type Body = {
  code?: string
  label?: string
  sort_order?: number
}

export default defineEventHandler(async (event) => {
  const { accessToken } = await requireOwner(event)
  const repo = makeSupabaseMaintenanceRepository(accessToken)

  const body = (await readBody(event)) as Body
  try {
    return await createPaymentMethod(repo, {
      code: String(body?.code || '').trim(),
      label: String(body?.label || '').trim(),
      sort_order: Number(body?.sort_order || 100)
    })
  } catch (caught) {
    const err = caught as { statusCode?: number; message?: string }
    if (err?.statusCode) throw err
    throw createError({ statusCode: 500, statusMessage: err?.message || 'Error inesperado' })
  }
})
