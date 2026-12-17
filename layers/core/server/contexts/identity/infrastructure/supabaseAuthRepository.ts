import { createError } from 'h3'

import type { AuthRepository, AuthSession, AuthUser, EmailLinkType, ProviderOutcome } from '../application/ports'
import {
  fetchWithTimeout,
  getSupabaseAnonClient,
  getSupabasePublicConfig,
  getSupabaseUserClient
} from '../../../utils/supabase'

type ProviderError = { name?: string; status?: number; code?: string; message?: string } | null | undefined

// Network failures, timeouts, rate limits and 5xx are transient: the caller answers 503 and keeps the cookies.
// Any other 4xx from Supabase Auth means the credential itself was rejected.
const classify = <T>(error: ProviderError): ProviderOutcome<T> => {
  const status = Number(error?.status || 0)
  const reason = String(error?.message || 'Error del proveedor de autenticación')
  if (error?.name === 'AuthRetryableFetchError' || !status || status >= 500 || status === 429) {
    return { status: 'unavailable', reason }
  }
  if (error?.code === 'refresh_token_already_used') {
    return { status: 'reused', reason }
  }
  return { status: 'invalid', reason }
}

const unexpected = <T>(err: unknown): ProviderOutcome<T> => ({
  status: 'unavailable',
  reason: String((err as Record<string, unknown>)?.message || 'Error del proveedor de autenticación')
})

const toUser = (user: { id: string; email?: string | null }): AuthUser => ({
  id: user.id,
  email: user.email || null
})

// Fields of a GoTrue response that this adapter reads.
type GoTrueBody = {
  error_code?: string
  code?: string
  msg?: string
  error_description?: string
  message?: string
  access_token?: string
  refresh_token?: string
  expires_in?: number
  user?: { id?: string; email?: string | null }
}

// Session checks run on every request: a slow or unreachable provider must turn into a quick 503,
// not a page that waits for the gateway's own timeout.
const AUTH_TIMEOUT_MS = 5_000

// Direct call to Supabase Auth (GoTrue) with the anon key and, if given, the user's token.
const callAuth = async (
  path: string,
  { method = 'POST', accessToken, body }: { method?: string; accessToken?: string; body: unknown }
): Promise<ProviderOutcome<GoTrueBody | null>> => {
  const { supabaseUrl, supabaseAnonKey } = getSupabasePublicConfig()
  let response: Response
  try {
    response = await fetchWithTimeout(AUTH_TIMEOUT_MS)(`${supabaseUrl}/auth/v1${path}`, {
      method,
      headers: {
        apikey: supabaseAnonKey,
        'content-type': 'application/json',
        ...(accessToken && { authorization: `Bearer ${accessToken}` })
      },
      body: JSON.stringify(body)
    })
  } catch (err) {
    return unexpected(err)
  }
  const data = (await response.json().catch(() => null)) as GoTrueBody | null
  if (!response.ok) {
    return classify({
      status: response.status,
      code: data?.error_code || data?.code,
      message: data?.msg || data?.error_description || data?.message || response.statusText
    })
  }
  return { status: 'ok', value: data }
}

const toSession = (outcome: ProviderOutcome<GoTrueBody | null>): ProviderOutcome<{ session: AuthSession; user: AuthUser }> => {
  if (outcome.status !== 'ok') return outcome
  const { access_token, refresh_token, expires_in, user } = outcome.value ?? {}
  if (!access_token || !refresh_token || !user?.id) {
    return { status: 'invalid', reason: 'Respuesta sin sesión' }
  }
  return {
    status: 'ok',
    value: {
      session: { access_token, refresh_token, expires_in },
      user: toUser({ id: user.id, email: user.email })
    }
  }
}

export const makeSupabaseAuthRepository = (): AuthRepository => {
  const supabase = getSupabaseAnonClient({ timeoutMs: AUTH_TIMEOUT_MS })

  return {
    async signIn(email: string, password: string) {
      const { data, error } = await supabase.auth.signInWithPassword({ email, password })

      if (error) {
        const outcome = classify(error)
        if (outcome.status === 'unavailable') {
          throw createError({ statusCode: 503, statusMessage: 'Servicio de autenticación no disponible' })
        }
        throw createError({ statusCode: 401, statusMessage: error.message })
      }
      if (!data.session || !data.user) {
        throw createError({ statusCode: 401, statusMessage: 'No se pudo iniciar sesión' })
      }

      return {
        session: {
          access_token: data.session.access_token,
          refresh_token: data.session.refresh_token,
          expires_in: data.session.expires_in
        },
        user: toUser(data.user)
      }
    },

    async resolveContext(accessToken: string) {
      try {
        const supabaseUser = getSupabaseUserClient(accessToken, { timeoutMs: AUTH_TIMEOUT_MS })
        const { data, error } = await supabaseUser.rpc('session_context')
        if (error || !data) return { status: 'unavailable', reason: error?.message || 'Sin contexto de sesión' }
        return {
          status: 'ok',
          context: {
            tenantId: data.tenant_id ?? null,
            role: data.role ?? null,
            permissions: data.permissions ?? [],
            tenants: data.tenants ?? [],
            passwordSetupRequired: data.password_setup_required === true
          }
        }
      } catch (caught) {
        const err = caught as { statusCode?: number; message?: string }
        return { status: 'unavailable', reason: String(err?.message || 'Error al consultar la sesión') }
      }
    },

    async selectTenant(accessToken, { sessionId, userId, tenantId }) {
      try {
        const supabaseUser = getSupabaseUserClient(accessToken, { timeoutMs: AUTH_TIMEOUT_MS })
        const { error } = await supabaseUser
          .from('session_tenants')
          .upsert({ session_id: sessionId, user_id: userId, tenant_id: tenantId }, { onConflict: 'session_id' })
        if (!error) return { status: 'ok', value: null }
        // 42501 (RLS) / 23503 (FK): no active membership in that business.
        return ['42501', '23503'].includes(String(error.code))
          ? { status: 'invalid', reason: error.message }
          : { status: 'unavailable', reason: error.message }
      } catch (err) {
        return unexpected<null>(err)
      }
    },

    async getUser(accessToken: string) {
      try {
        const { data, error } = await supabase.auth.getUser(accessToken)
        if (error) return classify<AuthUser>(error)
        if (!data.user?.id) return { status: 'invalid', reason: 'Token sin usuario' }
        return { status: 'ok', value: toUser(data.user) }
      } catch (err) {
        return unexpected<AuthUser>(err)
      }
    },

    // One direct call to the token endpoint: auth-js' refreshSession retries transient errors with backoff
    // for up to ~30 s, which would hold every page while the provider is down.
    async refreshSession(refreshToken: string) {
      return toSession(await callAuth('/token?grant_type=refresh_token', { body: { refresh_token: refreshToken } }))
    },

    async requestRecovery(email: string, redirectTo: string) {
      const outcome = await callAuth(`/recover?redirect_to=${encodeURIComponent(redirectTo)}`, { body: { email } })
      return outcome.status === 'ok' ? { status: 'ok', value: null } : outcome
    },

    async verifyEmailLink(tokenHash: string, type: EmailLinkType) {
      return toSession(await callAuth('/verify', { body: { token_hash: tokenHash, type } }))
    },

    async updatePassword(accessToken: string, password: string) {
      const outcome = await callAuth('/user', { method: 'PUT', accessToken, body: { password } })
      return outcome.status === 'ok' ? { status: 'ok', value: null } : outcome
    },

    async revokeSession(accessToken: string) {
      if (!accessToken) return { status: 'invalid', reason: 'Sin token' }
      try {
        // `local` revokes only the session of this terminal; other devices stay signed in.
        const { error } = await supabase.auth.admin.signOut(accessToken, 'local')
        if (error) return classify<null>(error)
        return { status: 'ok', value: null }
      } catch (err) {
        return unexpected<null>(err)
      }
    }
  }
}
