import { defineEventHandler, readBody, createError } from 'h3'

import { requireOwner } from '../../../utils/auth'
import { updateUnit, makeSupabaseMaintenanceRepository } from '../../../contexts/settings'

type Body = {
  label?: string
  active?: boolean
}

export default defineEventHandler(async (event) => {
  const { accessToken } = await requireOwner(event)
  const repo = makeSupabaseMaintenanceRepository(accessToken)

  const code = String(event.context.params?.code || '').trim()
  const body = (await readBody(event)) as Body
  try {
    return await updateUnit(repo, code, { label: String(body?.label || '').trim(), active: body?.active !== false })
  } catch (caught) {
    const err = caught as { statusCode?: number; message?: string }
    if (err?.statusCode) throw err
    throw createError({ statusCode: 500, statusMessage: err?.message || 'Error inesperado' })
  }
})
