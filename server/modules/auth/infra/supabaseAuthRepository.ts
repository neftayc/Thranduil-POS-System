import { createError } from 'h3'

import type { AuthRepository, AuthUser, ProviderOutcome } from '../ports'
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
  reason: String((err as any)?.message || 'Error del proveedor de autenticación')
})

const toUser = (user: { id: string; email?: string | null }): AuthUser => ({
  id: user.id,
  email: user.email || null
})

// Session checks run on every request: a slow or unreachable provider must turn into a quick 503,
// not a page that waits for the gateway's own timeout.
const AUTH_TIMEOUT_MS = 5_000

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
            tenants: data.tenants ?? []
          }
        }
      } catch (err: any) {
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
      const { supabaseUrl, supabaseAnonKey } = getSupabasePublicConfig()
      let response: Response
      try {
        response = await fetchWithTimeout(AUTH_TIMEOUT_MS)(`${supabaseUrl}/auth/v1/token?grant_type=refresh_token`, {
          method: 'POST',
          headers: { apikey: supabaseAnonKey, 'content-type': 'application/json' },
          body: JSON.stringify({ refresh_token: refreshToken })
        })
      } catch (err) {
        return unexpected(err)
      }

      const body: any = await response.json().catch(() => null)
      if (!response.ok) {
        return classify({
          status: response.status,
          code: body?.error_code || body?.code,
          message: body?.msg || body?.error_description || body?.message || response.statusText
        })
      }
      if (!body?.access_token || !body?.refresh_token || !body?.user?.id) {
        return { status: 'invalid', reason: 'Renovación sin sesión' }
      }
      return {
        status: 'ok',
        value: {
          session: {
            access_token: body.access_token,
            refresh_token: body.refresh_token,
            expires_in: body.expires_in
          },
          user: toUser(body.user)
        }
      }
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
