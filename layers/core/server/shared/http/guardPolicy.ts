// Pure rules of the global API guard (architecture §10). Kept apart from the middleware so tests can import them.

// Public by design. Each one authenticates with its own mechanism (or none, with its own limits):
// sign-in/sign-out, the connector credential (requireAgentCredential) and the seller identification flow.
// Exact paths, no prefixes: a new sub-route stays protected until it is listed here on purpose.
export const PUBLIC_API_PATHS: readonly string[] = [
  '/api/auth/sign-in',
  '/api/auth/sign-out',
  // Password recovery request and the landing of invitation/recovery links (F2): no session yet.
  '/api/auth/recover',
  '/api/auth/confirm',
  '/api/agent/context',
  '/api/agent/instructions',
  '/api/agent/identification',
  '/api/agent/identification/lookup',
  '/api/agent/identification/approve',
  // Outbox sweep (F1-T15): no session; it checks the shared secret itself (x-outbox-secret).
  '/api/internal/outbox/dispatch'
]

// Account routes: they need a verified session but work before a business is selected (sign-in with several
// memberships lands here to pick one).
export const ACCOUNT_API_PATHS: readonly string[] = ['/api/auth/me', '/api/auth/tenant', '/api/auth/password']

export const isAccountApiPath = (path: string): boolean => ACCOUNT_API_PATHS.includes(normalizeApiPath(path))

// Path without query string, duplicate slashes or trailing slash. It is NOT percent-decoded: the router does not
// decode either, so an encoded variant matches no route and, not being listed, is denied (fail closed).
export const normalizeApiPath = (rawPath: string): string => {
  const path = (String(rawPath || '').split(/[?#]/)[0] ?? '').replace(/\/{2,}/g, '/')
  return path.length > 1 ? path.replace(/\/+$/, '') : path
}

export const isApiPath = (path: string): boolean => {
  const lower = normalizeApiPath(path).toLowerCase()
  return lower === '/api' || lower.startsWith('/api/')
}

export const isPublicApiPath = (path: string): boolean => PUBLIC_API_PATHS.includes(normalizeApiPath(path))

// Emergency switch: GUARD_ENFORCE=false (or 0/off/no) only logs what the guard would reject. Enforced by default.
export const isGuardEnforced = (env: Record<string, string | undefined> = process.env): boolean =>
  !['false', '0', 'off', 'no'].includes(String(env.GUARD_ENFORCE ?? '').trim().toLowerCase())
