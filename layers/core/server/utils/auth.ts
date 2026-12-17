import type { H3Event } from 'h3'
import { createError, deleteCookie, getCookie, getHeader, setCookie } from 'h3'

import { effectivePermissions, isPermission } from '../shared/domain/permissions'
import {
  isSessionFailure,
  makeRefreshCoalescer,
  makeSupabaseAuthRepository,
  resolveSession,
  signOutSession,
  type AuthSession,
  type AuthUser,
  type SessionContext,
  type SignOutResult
} from '../contexts/identity'

const ACCESS_COOKIE = 'papeleria_at'
const REFRESH_COOKIE = 'papeleria_rt'

// Shared by every request of this server instance (see makeRefreshCoalescer).
const refreshCoalescer = makeRefreshCoalescer()

// event.context is typed in layers/core/server/shared/http/context.d.ts.
const ctx = (event: H3Event) => event.context

const getRepository = (event: H3Event) => {
  const context = ctx(event)
  if (!context.papeleriaAuthRepository) context.papeleriaAuthRepository = makeSupabaseAuthRepository()
  return context.papeleriaAuthRepository
}

const getCookieOptions = (event: H3Event) => {
  const forwardedProto = getHeader(event, 'x-forwarded-proto')
  const isHttps = forwardedProto === 'https' || (event.node.req.socket as unknown as { encrypted?: boolean })?.encrypted === true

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
  delete context.papeleriaSessionContext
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

// Business context of the verified session (F2): selected business, current role and grants, and the businesses
// the person belongs to. Read once per request; 503 when it cannot be read.
export const getSessionContext = async (event: H3Event): Promise<SessionContext> => {
  const context = ctx(event)
  if (context.papeleriaSessionContext) return context.papeleriaSessionContext

  const { accessToken } = await requireSession(event)
  const resolved = await getRepository(event).resolveContext(accessToken)
  if (resolved.status === 'unavailable') {
    throw createError({ statusCode: 503, statusMessage: 'No se pudo comprobar el rol. Intenta de nuevo.' })
  }

  context.papeleriaSessionContext = resolved.context
  return resolved.context
}

// Role in the selected business. 403 without one: `tenant_required` when the person still has to pick a business.
export const getUserRole = async (event: H3Event): Promise<string> => {
  const { role, tenants } = await getSessionContext(event)
  if (role) return role
  throw tenants.length
    ? createError({ statusCode: 403, statusMessage: 'Elige un negocio', data: { code: 'tenant_required' } })
    : createError({ statusCode: 403, statusMessage: 'Usuario sin acceso a ningún negocio' })
}

// What the browser gets about its session (/api/auth/me, /api/auth/tenant): effective permissions, not raw grants.
export const sessionView = (user: AuthUser, { tenantId, role, permissions, tenants, passwordSetupRequired }: SessionContext) => ({
  user,
  tenantId,
  role,
  permissions: [...effectivePermissions(role, permissions.filter(isPermission))],
  tenants,
  passwordSetupRequired
})

// Session id of a verified access token (claim `session_id`): the key of the business selection.
const sessionIdOf = (accessToken: string): string => {
  const payload = JSON.parse(Buffer.from(accessToken.split('.')[1] ?? '', 'base64url').toString() || '{}')
  return String(payload.session_id || '')
}

// Selects a business for this terminal's session and renews the token so it carries the new business (D64).
// 403 without an active membership there; the cookies and the request context move to the new session.
export const selectTenant = async (event: H3Event, tenantId: string): Promise<SessionContext> => {
  const { user, accessToken } = await requireSession(event)
  const repo = getRepository(event)

  const saved = await repo.selectTenant(accessToken, { sessionId: sessionIdOf(accessToken), userId: user.id, tenantId })
  if (saved.status === 'invalid') throw createError({ statusCode: 403, statusMessage: 'Sin acceso a ese negocio' })
  if (saved.status !== 'ok') throw createError({ statusCode: 503, statusMessage: 'No se pudo cambiar de negocio' })

  const renewed = await refreshCoalescer(repo, String(getCookie(event, REFRESH_COOKIE) || ''))
  if (renewed.status !== 'ok') throw createError({ statusCode: 503, statusMessage: 'No se pudo renovar la sesión' })
  setAuthCookies(event, renewed.value.session)

  const context = ctx(event)
  delete context.papeleriaSessionContext
  context.papeleriaAccessToken = renewed.value.session.access_token
  context.papeleriaSessionPromise = Promise.resolve({ user, accessToken: renewed.value.session.access_token })
  return getSessionContext(event)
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

// The business selected in the verified session; routes on the admin client filter by it (F7-T12).
export const requireTenantId = async (event: H3Event) => {
  const { tenantId } = await getSessionContext(event)
  if (!tenantId) throw createError({ statusCode: 403, statusMessage: 'Selecciona un negocio' })
  return tenantId
}

// Revokes this terminal's session and always clears the local cookies.
export const signOutCurrentSession = async (event: H3Event): Promise<SignOutResult> => {
  let result: SignOutResult
  try {
    result = await signOutSession(getRepository(event), refreshCoalescer, {
      accessToken: String(getCookie(event, ACCESS_COOKIE) || ''),
      refreshToken: String(getCookie(event, REFRESH_COOKIE) || '')
    })
  } catch (caught) {
    const err = caught as { statusCode?: number; message?: string }
    result = { revoked: false, reason: String(err?.message || 'No se pudo confirmar el cierre de sesión') }
  }
  clearAuthCookies(event)
  return result
}
