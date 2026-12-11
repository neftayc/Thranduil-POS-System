import { createError, defineEventHandler, readBody } from 'h3'
import { requireAccessToken } from '../../../layers/core/server/utils/auth'
import { getSupabaseUserClient } from '../../../layers/core/server/utils/supabase'
import { matchProductsCore } from '../../utils/aiLogic'

export default defineEventHandler(async (event) => {
  // S11: only a verified session, before reading the body or calling OpenAI.
  // The former `x-webhook-token` / arbitrary `Bearer` bypass served the removed WhatsApp webhook.
  const token = await requireAccessToken(event)
  
  const supabase = getSupabaseUserClient(token)
  
  const body = await readBody(event) as {
    items: Array<{ qty: number; item: string; raw?: string }>
  }

  if (!body?.items || !Array.isArray(body.items) || body.items.length === 0) {
    throw createError({ statusCode: 400, statusMessage: 'Se requiere un array de items' })
  }

  try {
     return await matchProductsCore(body.items, supabase)
  } catch (err: any) {
     throw createError({ statusCode: 500, statusMessage: err.message })
  }
})
