import { createError } from 'h3'

import type { AuthRepository, AuthSession, AuthUser, ProviderOutcome } from './ports'

// D64: Nitro verifies the session with the identity provider on every request before using the user.
// The JWT payload is only read to schedule a renewal; it is never trusted as identity.

export type VerifiedSession = {
  user: AuthUser
  accessToken: string
  // Present when the session was renewed during this request: the caller must store the new cookies.
  renewed: AuthSession | null
}

// `clearCookies` is false when the cookies may still hold a valid session (provider down, or a concurrent
// request already renewed them), so the browser keeps them and can retry.
export type SessionFailure = Error & { statusCode: 401 | 503; statusMessage: string; clearCookies: boolean }

const failure = (statusCode: 401 | 503, statusMessage: string, clearCookies: boolean): SessionFailure =>
  Object.assign(createError({ statusCode, statusMessage }), { clearCookies }) as SessionFailure

export const isSessionFailure = (err: unknown): err is SessionFailure =>
  typeof (err as Record<string, unknown>)?.clearCookies === 'boolean' && [401, 503].includes(Number((err as Record<string, unknown>)?.statusCode))

const decodeBase64Url = (value: string) => {
  const normalized = value.replace(/-/g, '+').replace(/_/g, '/')
  return Buffer.from(normalized, 'base64').toString('utf8')
}

// Unverified read of `exp`, used only to renew before the token expires.
export const readJwtExp = (jwt: string): number | null => {
  const payload = String(jwt || '').split('.')[1]
  if (!payload) return null
  try {
    const exp = JSON.parse(decodeBase64Url(payload))?.exp
    return typeof exp === 'number' && Number.isFinite(exp) ? exp : null
  } catch {
    return null
  }
}

const isExpiringSoon = (jwt: string, nowMs: number, withinSeconds = 60) => {
  const exp = readJwtExp(jwt)
  if (!exp) return false
  return exp * 1000 <= nowMs + withinSeconds * 1000
}

type RefreshResult = ProviderOutcome<{ session: AuthSession; user: AuthUser }>

// Two tabs (or two parallel requests) can present the same refresh token at once. While a renewal is in
// flight, requests of this server instance share that single provider call and its result.
// The result is not kept after it settles: a later request (even milliseconds later, or after a sign-out)
// asks the provider again, whose `refresh_token_reuse_interval` covers near-simultaneous retries and
// still honours revocations.
export const makeRefreshCoalescer = () => {
  const inFlight = new Map<string, Promise<RefreshResult>>()

  return (repo: AuthRepository, refreshToken: string): Promise<RefreshResult> => {
    const existing = inFlight.get(refreshToken)
    if (existing) return existing

    const promise = repo.refreshSession(refreshToken).finally(() => {
      inFlight.delete(refreshToken)
    })
    inFlight.set(refreshToken, promise)
    return promise
  }
}

export type RefreshCoalescer = ReturnType<typeof makeRefreshCoalescer>

export const resolveSession = async (
  repo: AuthRepository,
  refresh: RefreshCoalescer,
  input: { accessToken: string; refreshToken: string },
  now: () => number = Date.now
): Promise<VerifiedSession> => {
  const accessToken = String(input.accessToken || '')
  const refreshToken = String(input.refreshToken || '')

  const shouldRenewFirst = Boolean(accessToken && refreshToken && isExpiringSoon(accessToken, now()))

  if (accessToken && !shouldRenewFirst) {
    const verified = await repo.getUser(accessToken)
    if (verified.status === 'ok') {
      return { user: verified.value, accessToken, renewed: null }
    }
    if (verified.status === 'unavailable') {
      throw failure(503, 'Servicio de autenticación no disponible', false)
    }
    if (!refreshToken) {
      throw failure(401, 'Sesión inválida', true)
    }
    // Invalid or expired access token: try the renewal below.
  }

  if (!refreshToken) {
    throw failure(401, 'No autenticado', Boolean(accessToken))
  }

  const renewed = await refresh(repo, refreshToken)
  switch (renewed.status) {
    case 'ok':
      return { user: renewed.value.user, accessToken: renewed.value.session.access_token, renewed: renewed.value.session }
    case 'unavailable':
      throw failure(503, 'Servicio de autenticación no disponible', false)
    case 'reused':
      // Another request already rotated this token and set the new cookies; do not erase them.
      throw failure(401, 'Sesión renovada en otra petición', false)
    default:
      throw failure(401, 'Sesión vencida', true)
  }
}

export type SignOutResult = {
  // true when the provider confirmed that this terminal's session can no longer be renewed.
  revoked: boolean
  reason: string | null
}

// Closes only the session of this terminal (scope `local`). Uses the refresh token when the access token has expired.
export const signOutSession = async (
  repo: AuthRepository,
  refresh: RefreshCoalescer,
  input: { accessToken: string; refreshToken: string }
): Promise<SignOutResult> => {
  const accessToken = String(input.accessToken || '')
  const refreshToken = String(input.refreshToken || '')

  if (!accessToken && !refreshToken) return { revoked: true, reason: null }

  let lastReason = 'No se pudo confirmar el cierre de sesión'

  if (accessToken) {
    const result = await repo.revokeSession(accessToken)
    if (result.status === 'ok') return { revoked: true, reason: null }
    if (result.status === 'unavailable' || !refreshToken) {
      return { revoked: false, reason: result.reason || lastReason }
    }
    lastReason = result.reason || lastReason
  }

  const renewed = await refresh(repo, refreshToken)
  if (renewed.status !== 'ok') {
    // An invalid refresh token cannot renew the session anymore: nothing is left to revoke.
    if (renewed.status === 'invalid') return { revoked: true, reason: null }
    return { revoked: false, reason: renewed.reason || lastReason }
  }

  const result = await repo.revokeSession(renewed.value.session.access_token)
  if (result.status === 'ok') return { revoked: true, reason: null }
  return { revoked: false, reason: result.reason || lastReason }
}
