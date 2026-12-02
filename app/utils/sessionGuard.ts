type SessionInfo = { user: { id: string; email: string | null }; role: string }

export type SessionCheck =
  | { status: 'ok'; role: string }
  | { status: 'login' } // 401/403: no session or no role
  | { status: 'unavailable' } // 503, network: the session may still be valid

// Only fetches; navigation stays in each middleware body, where Nuxt keeps its context across `await`.
export const checkSession = async (): Promise<SessionCheck> => {
  try {
    const { role } = await $fetch<SessionInfo>('/api/auth/me', { retry: 0 })
    return { status: 'ok', role }
  } catch (err: any) {
    const status = Number(err?.statusCode || err?.response?.status || 0)
    return status === 401 || status === 403 ? { status: 'login' } : { status: 'unavailable' }
  }
}

// Recoverable error page (error.vue offers «Reintentar») without discarding the session cookies.
// `fatal` makes Nuxt render it on the first navigation too.
export const sessionUnavailableError = () =>
  createError({
    fatal: true,
    statusCode: 503,
    statusMessage: 'No se pudo comprobar la sesión. Revisa la conexión e intenta de nuevo.'
  })
