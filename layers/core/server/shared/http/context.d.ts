// Types event.context (replaces the old `(event.context as any)` casts). Keys prefixed `papeleria` are the
// verified-session cache of server/utils/auth.ts (one identity per request). `user`, `role` and `tenantId` are
// loaded by the global guard (layers/core/server/middleware/guard.ts).
import type { AuthRepository, AuthUser, SessionContext } from '../../contexts/identity'

declare module 'h3' {
  interface H3EventContext {
    papeleriaAccessToken?: string
    papeleriaUser?: AuthUser
    papeleriaUserId?: string
    papeleriaSessionContext?: SessionContext
    papeleriaSessionPromise?: Promise<{ user: AuthUser; accessToken: string }>
    papeleriaAuthRepository?: AuthRepository
    /** Verified user (guard). */
    user?: AuthUser
    /** Role of the verified user (guard). */
    role?: string
    /** Business selected in the session (guard); unset on the account routes before a selection. */
    tenantId?: string
    /** Business of the sales agent's connector credential (F8-T5); never taken from the request. */
    agentTenantId?: string
  }
}

export {}
