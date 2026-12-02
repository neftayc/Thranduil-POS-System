import type { H3Event } from 'h3'
import { createError, deleteCookie, getCookie, getHeader, setCookie } from 'h3'

import type { AuthRepository, AuthSession, AuthUser } from '../modules/auth/ports'
import {
  isSessionFailure,
  makeRefreshCoalescer,
  resolveSession,
  signOutSession,
  type SignOutResult
} from '../modules/auth/app/session'
import { makeSupabaseAuthRepository } from '../modules/auth/infra/supabaseAuthRepository'

const ACCESS_COOKIE = 'papeleria_at'
const REFRESH_COOKIE = 'papeleria_rt'

// Shared by every request of this server instance (see makeRefreshCoalescer).
const refreshCoalescer = makeRefreshCoalescer()

type AuthContext = {
  papeleriaAccessToken?: string
  papeleriaUser?: AuthUser
  papeleriaUserId?: string
  papeleriaUserRole?: string
  papeleriaSessionPromise?: Promise<{ user: AuthUser; accessToken: string }>
  papeleriaAuthRepository?: AuthRepository
}

const ctx = (event: H3Event) => event.context as AuthContext

const getRepository = (event: H3Event) => {
  const context = ctx(event)
  if (!context.papeleriaAuthRepository) context.papeleriaAuthRepository = makeSupabaseAuthRepository()
  return context.papeleriaAuthRepository
}

const getCookieOptions = (event: H3Event) => {
  const forwardedProto = getHeader(event, 'x-forwarded-proto')
  const isHttps = forwardedProto === 'https' || (event.node.req.socket as any)?.encrypted === true

  return {
    httpOnly: true as const,
    secure: isHttps,
    sameSite: 'lax' as const,
    path: '/' as const
  }
}

export const setAuthCookies = (event: H3Event, session: AuthSession) => {
  const base = getCookieOptions(event)
  const accessMaxAge = Math.max(60, Number(session.expires_in || 60 * 60))
  const refreshMaxAge = 60 * 60 * 24 * 60 // 60 days

  setCookie(event, ACCESS_COOKIE, session.access_token, { ...base, maxAge: accessMaxAge })
  setCookie(event, REFRESH_COOKIE, session.refresh_token, { ...base, maxAge: refreshMaxAge })
}

export const clearAuthCookies = (event: H3Event) => {
  const base = getCookieOptions(event)
  deleteCookie(event, ACCESS_COOKIE, base)
  deleteCookie(event, REFRESH_COOKIE, base)

  const context = ctx(event)
  delete context.papeleriaAccessToken
  delete context.papeleriaUser
  delete context.papeleriaUserRole
  delete context.papeleriaUserId
  delete context.papeleriaSessionPromise
}

// Verifies the session once per request with Supabase Auth (D64) and reuses the result.
// 401: missing, invalid or expired credential. 503: the provider could not answer; cookies are kept to retry.
export const requireSession = (event: H3Event) => {
  const context = ctx(event)
  if (context.papeleriaSessionPromise) return context.papeleriaSessionPromise

  const promise = (async () => {
    try {
      const verified = await resolveSession(getRepository(event), refreshCoalescer, {
        accessToken: String(getCookie(event, ACCESS_COOKIE) || ''),
        refreshToken: String(getCookie(event, REFRESH_COOKIE) || '')
      })
      if (verified.renewed) setAuthCookies(event, verified.renewed)

      context.papeleriaAccessToken = verified.accessToken
      context.papeleriaUser = verified.user
      context.papeleriaUserId = verified.user.id
      return { user: verified.user, accessToken: verified.accessToken }
    } catch (err) {
      if (isSessionFailure(err) && err.clearCookies) clearAuthCookies(event)
      throw err
    }
  })()

  context.papeleriaSessionPromise = promise
  // A failed verification is not cached: a later call in the same request asks again.
  promise.catch(() => {
    if (context.papeleriaSessionPromise === promise) delete context.papeleriaSessionPromise
  })
  return promise
}

export const requireAccessToken = async (event: H3Event) => {
  const { accessToken } = await requireSession(event)
  return accessToken
}

export const getUserIdFromAccessToken = async (event: H3Event) => {
  const { user } = await requireSession(event)
  return user.id
}

// Role from the current profile (F0). F2 replaces it with the business membership.
// 403 when the user has no role; 503 when it cannot be read. There is no default role.
export const getUserRole = async (event: H3Event) => {
  const context = ctx(event)
  if (context.papeleriaUserRole) return context.papeleriaUserRole

  const { accessToken } = await requireSession(event)
  const role = await getRepository(event).resolveRole(accessToken)

  if (role.status === 'missing') {
    throw createError({ statusCode: 403, statusMessage: 'Usuario sin rol asignado' })
  }
  if (role.status === 'unavailable') {
    throw createError({ statusCode: 503, statusMessage: 'No se pudo comprobar el rol. Intenta de nuevo.' })
  }

  context.papeleriaUserRole = role.role
  return role.role
}

export const requireRole = async (event: H3Event, roles: readonly string[]) => {
  const role = await getUserRole(event)
  if (!roles.includes(role)) {
    throw createError({ statusCode: 403, statusMessage: 'Acceso denegado' })
  }
  const { accessToken, user } = await requireSession(event)
  return { accessToken, userId: user.id, role }
}

export const requireOwner = (event: H3Event) => requireRole(event, ['owner'])

const READ_METHODS = new Set(['GET', 'HEAD'])

// For routes that serve reads and writes: reads need a verified session; any other method needs one of `writeRoles`.
// Call it before creating the admin client or reading the body.
export const requireSessionOrRoleForWrite = async (event: H3Event, writeRoles: readonly string[]) => {
  if (READ_METHODS.has(String(event.method || '').toUpperCase())) {
    await requireSession(event)
    return
  }
  await requireRole(event, writeRoles)
}

// Revokes this terminal's session and always clears the local cookies.
export const signOutCurrentSession = async (event: H3Event): Promise<SignOutResult> => {
  let result: SignOutResult
  try {
    result = await signOutSession(getRepository(event), refreshCoalescer, {
      accessToken: String(getCookie(event, ACCESS_COOKIE) || ''),
      refreshToken: String(getCookie(event, REFRESH_COOKIE) || '')
    })
  } catch (err: any) {
    result = { revoked: false, reason: String(err?.message || 'No se pudo confirmar el cierre de sesión') }
  }
  clearAuthCookies(event)
  return result
}
