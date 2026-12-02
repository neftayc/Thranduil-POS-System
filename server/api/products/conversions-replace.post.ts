import { defineEventHandler, readBody, createError } from 'h3'

import { requireRole } from '../../utils/auth'
import { replaceProductUnitConversions } from '../../modules/products/app/replaceConversions'
import { makeSupabaseProductsRepository } from '../../modules/products/infra/supabaseProductsRepository'

type Body = {
  p_product_id?: string
  p_items?: any
}

export default defineEventHandler(async (event) => {
  // S12: products.edit (§10.1) → owner or manager.
  const { accessToken } = await requireRole(event, ['owner', 'manager'])
  const repo = makeSupabaseProductsRepository(accessToken)

  const body = (await readBody(event)) as Body
  try {
    return await replaceProductUnitConversions(repo, {
      p_product_id: String(body?.p_product_id || '').trim(),
      p_items: body?.p_items ?? []
    })
  } catch (err: any) {
    if (err?.statusCode) throw err
    throw createError({ statusCode: 500, statusMessage: err?.message || 'Error inesperado' })
  }
})
