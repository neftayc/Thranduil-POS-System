import { defineEventHandler, createError } from 'h3'

import { requireAccessToken } from '../utils/auth'
import { listSuppliers, makeSupabaseSuppliersRepository } from '../contexts/suppliers'

export default defineEventHandler(async (event) => {
  const accessToken = await requireAccessToken(event)
  const repo = makeSupabaseSuppliersRepository(accessToken)

  try {
    return await listSuppliers(repo)
  } catch (caught) {
    const err = caught as { statusCode?: number; message?: string }
    if (err?.statusCode) throw err
    throw createError({ statusCode: 500, statusMessage: err?.message || 'Error inesperado' })
  }
})
