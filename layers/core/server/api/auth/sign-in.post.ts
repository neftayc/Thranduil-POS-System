import { defineEventHandler, readBody, createError } from 'h3'

import { setAuthCookies } from '../../utils/auth'
import { signIn, makeSupabaseAuthRepository } from '../../contexts/identity'

type Body = {
  email?: string
  password?: string
}

export default defineEventHandler(async (event) => {
  const repo = makeSupabaseAuthRepository()
  const body = (await readBody(event)) as Body
  try {
    const result = await signIn(repo, {
      email: String(body?.email || '').trim(),
      password: String(body?.password || '')
    })

    setAuthCookies(event, result.session)

    return { ok: true, user: result.user }
  } catch (caught) {
    const err = caught as { statusCode?: number; message?: string }
    if (err?.statusCode) throw err
    throw createError({ statusCode: 500, statusMessage: err?.message || 'Error inesperado' })
  }
})
