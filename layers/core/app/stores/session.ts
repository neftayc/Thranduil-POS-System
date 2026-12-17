import { defineStore } from 'pinia'
import { computed, ref } from 'vue'

import type { Permission } from '../../server/shared/domain/permissions'

// Session of the signed-in user, loaded once per page load from /api/auth/me. The frontend only uses it to
// show or hide things and to redirect; the server and the database still authorize every operation (§10).

// Nuxt's global `$fetch` (ofetch). Declared here because the strict typecheck runs on the server project, which
// does not include the app auto-import types; tests stub it with vi.stubGlobal.
declare const $fetch: <T>(url: string, options?: { retry?: number; method?: 'POST'; body?: unknown }) => Promise<T>

export type SessionLoadResult =
  | { status: 'ok' }
  | { status: 'login' } // 401/403: no session or no role
  | { status: 'password' } // membership is pending the first password
  | { status: 'select' } // signed in with several businesses and none selected yet
  | { status: 'unavailable' } // 503, network: the session may still be valid

export type TenantOption = { id: string; name: string; role: string }

type MeResponse = {
  user: { id: string; email: string | null }
  role: string | null
  permissions: Permission[]
  tenantId: string | null
  tenants: TenantOption[]
  passwordSetupRequired: boolean
}

export const useSessionStore = defineStore('session', () => {
  const user = ref<MeResponse['user'] | null>(null)
  const role = ref('')
  const permissions = ref<readonly string[]>([])
  const tenantId = ref('')
  const tenants = ref<TenantOption[]>([])
  const passwordSetupRequired = ref(false)
  const loaded = ref(false)

  // Concurrent callers (several middlewares, app shell, pages) share one request.
  let inflight: Promise<SessionLoadResult> | null = null

  const accessStatus = (): SessionLoadResult => {
    if (tenantId.value) return { status: 'ok' }
    if (passwordSetupRequired.value && !tenants.value.length) return { status: 'password' }
    return { status: 'select' }
  }

  const apply = (me: MeResponse): SessionLoadResult => {
    user.value = me.user
    role.value = me.role ?? ''
    permissions.value = me.permissions ?? []
    tenantId.value = me.tenantId ?? ''
    tenants.value = me.tenants ?? []
    passwordSetupRequired.value = me.passwordSetupRequired === true
    loaded.value = true
    return accessStatus()
  }

  const fetchMe = async (): Promise<SessionLoadResult> => {
    try {
      return apply(await $fetch<MeResponse>('/api/auth/me', { retry: 0 }))
    } catch (err: unknown) {
      const e = err as { statusCode?: number; response?: { status?: number } } | null
      const status = Number(e?.statusCode || e?.response?.status || 0)
      return status === 401 || status === 403 ? { status: 'login' } : { status: 'unavailable' }
    }
  }

  // Failures are not cached: the next call asks again (e.g. «Reintentar» after a 503).
  const load = (): Promise<SessionLoadResult> => {
    if (loaded.value) return Promise.resolve(accessStatus())
    inflight ??= fetchMe().finally(() => {
      inflight = null
    })
    return inflight
  }

  // Selects the business of this terminal's session; the server renews the token and answers like /api/auth/me.
  const selectTenant = async (id: string) =>
    apply(await $fetch<MeResponse>('/api/auth/tenant', { method: 'POST', body: { tenantId: id } }))

  /**
   * Asks the server again (another tab switched business or signed out, or this tab comes back after a while).
   * `changed`: the user or the business is no longer the one this tab shows, so its screens must be discarded.
   * `unavailable` keeps the current context so the user can retry.
   */
  const revalidate = async (): Promise<SessionLoadResult | { status: 'changed' }> => {
    const before = loaded.value ? `${user.value?.id}|${tenantId.value}` : null
    const result = await fetchMe()
    if (result.status === 'unavailable' || before === null) return result
    if (result.status === 'login') return result
    return before === `${user.value?.id}|${tenantId.value}` ? result : { status: 'changed' }
  }

  const can = (permission: Permission): boolean => permissions.value.includes(permission)

  // Called on sign-out and when landing on /login, so a stale session is never reused.
  const reset = () => {
    user.value = null
    role.value = ''
    permissions.value = []
    tenantId.value = ''
    tenants.value = []
    passwordSetupRequired.value = false
    loaded.value = false
    inflight = null
  }

  const isLoaded = computed(() => loaded.value)

  return { user, role, permissions, tenantId, tenants, isLoaded, load, revalidate, selectTenant, can, reset }
})
