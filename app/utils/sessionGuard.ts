import type { Permission } from '../../layers/core/server/shared/domain/permissions'

export type AccessCheck =
  | { status: 'ok' }
  | { status: 'login' } // 401/403: no session or no role
  | { status: 'select' } // several businesses, none selected: /seleccionar-negocio
  | { status: 'forbidden' } // signed in, but without the required permission
  | { status: 'unavailable' } // 503, network: the session may still be valid

// Loads the session store once per page load (concurrent callers share the request) and checks the permission.
// Only decides; navigation stays in each middleware body, where Nuxt keeps its context across `await`.
// A page can declare its own permission with `definePageMeta({ permission: '...' })`; `fallback` applies otherwise.
export const checkAccess = async (permission?: Permission): Promise<AccessCheck> => {
  const session = useSessionStore()
  const result = await session.load()
  if (result.status !== 'ok') return result
  if (permission && !session.can(permission)) return { status: 'forbidden' }
  return { status: 'ok' }
}

export const pagePermission = (meta: Record<string, unknown>, fallback: Permission): Permission =>
  typeof meta.permission === 'string' ? (meta.permission as Permission) : fallback

// Recoverable error page (error.vue offers «Reintentar») without discarding the session cookies.
// `fatal` makes Nuxt render it on the first navigation too.
export const sessionUnavailableError = () =>
  createError({
    fatal: true,
    statusCode: 503,
    statusMessage: 'No se pudo comprobar la sesión. Revisa la conexión e intenta de nuevo.'
  })
