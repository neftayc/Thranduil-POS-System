import { defineStore } from 'pinia'
import { computed, ref } from 'vue'

import type { Permission } from '../../server/shared/domain/permissions'

// Session of the signed-in user, loaded once per page load from /api/auth/me. The frontend only uses it to
// show or hide things and to redirect; the server and the database still authorize every operation (§10).

// Nuxt's global `$fetch` (ofetch). Declared here because the strict typecheck runs on the server project, which
// does not include the app auto-import types; tests stub it with vi.stubGlobal.
declare const $fetch: <T>(url: string, options?: { retry?: number }) => Promise<T>

export type SessionLoadResult =
  | { status: 'ok' }
  | { status: 'login' } // 401/403: no session or no role
  | { status: 'unavailable' } // 503, network: the session may still be valid

type MeResponse = {
  user: { id: string; email: string | null }
  role: string
  permissions: Permission[]
  tenantId: string
}

export const useSessionStore = defineStore('session', () => {
  const user = ref<MeResponse['user'] | null>(null)
  const role = ref('')
  const permissions = ref<readonly string[]>([])
  const tenantId = ref('')
  const loaded = ref(false)

  // Concurrent callers (several middlewares, app shell, pages) share one request.
  let inflight: Promise<SessionLoadResult> | null = null

  const fetchMe = async (): Promise<SessionLoadResult> => {
    try {
      const me = await $fetch<MeResponse>('/api/auth/me', { retry: 0 })
      user.value = me.user
      role.value = me.role
      permissions.value = me.permissions ?? []
      tenantId.value = me.tenantId ?? ''
      loaded.value = true
      return { status: 'ok' }
    } catch (err: unknown) {
      const e = err as { statusCode?: number; response?: { status?: number } } | null
      const status = Number(e?.statusCode || e?.response?.status || 0)
      return status === 401 || status === 403 ? { status: 'login' } : { status: 'unavailable' }
    }
  }

  // Failures are not cached: the next call asks again (e.g. «Reintentar» after a 503).
  const load = (): Promise<SessionLoadResult> => {
    if (loaded.value) return Promise.resolve({ status: 'ok' })
    inflight ??= fetchMe().finally(() => {
      inflight = null
    })
    return inflight
  }

  const can = (permission: Permission): boolean => permissions.value.includes(permission)

  // Called on sign-out and when landing on /login, so a stale session is never reused.
  const reset = () => {
    user.value = null
    role.value = ''
    permissions.value = []
    tenantId.value = ''
    loaded.value = false
    inflight = null
  }

  const isLoaded = computed(() => loaded.value)

  return { user, role, permissions, tenantId, isLoaded, load, can, reset }
})
