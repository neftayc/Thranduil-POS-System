import { defineEventHandler, createError } from 'h3'

import { requireOwner } from '../utils/auth'
import { getMaintenanceData, makeSupabaseMaintenanceRepository } from '../contexts/settings'

export default defineEventHandler(async (event) => {
  const { accessToken } = await requireOwner(event)
  const repo = makeSupabaseMaintenanceRepository(accessToken)

  try {
    return await getMaintenanceData(repo)
  } catch (caught) {
    const err = caught as { statusCode?: number; message?: string }
    if (err?.statusCode) throw err
    throw createError({ statusCode: 500, statusMessage: err?.message || 'Error inesperado' })
  }
})
