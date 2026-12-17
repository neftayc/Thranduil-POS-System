export type AuthUser = {
  id: string
  email: string | null
}

export type AuthSession = {
  access_token: string
  refresh_token: string
  expires_in?: number | null
}

export type TenantOption = { id: string; name: string; role: string }

// The session's business context (F2): the selected business and the current role and grants in it, plus every
// business where the person has an active membership. tenantId and role are null until a business is selected.
export type SessionContext = {
  tenantId: string | null
  role: string | null
  permissions: string[]
  tenants: TenantOption[]
  passwordSetupRequired: boolean
}

export type SignInResult = {
  session: AuthSession
  user: AuthUser
  context: SessionContext
}

// Outcome of asking the identity provider about a credential.
// `invalid`: the provider rejected it (401 for the caller).
// `unavailable`: the provider could not answer (503, the caller may retry).
// `reused`: a rotated refresh token was presented again, usually by a concurrent request that already renewed it.
export type ProviderOutcome<T> =
  | { status: 'ok'; value: T }
  | { status: 'invalid'; reason: string }
  | { status: 'unavailable'; reason: string }
  | { status: 'reused'; reason: string }

// Links sent by email (F2): an invitation to a new account or a password recovery.
export type EmailLinkType = 'invite' | 'recovery'

export type ContextOutcome = { status: 'ok'; context: SessionContext } | { status: 'unavailable'; reason: string }

export type AuthRepository = {
  signIn(email: string, password: string): Promise<{ session: AuthSession; user: AuthUser }>
  resolveContext(accessToken: string): Promise<ContextOutcome>
  // Stores the business selected in this Auth session; the database checks the membership (F2-T2).
  selectTenant(accessToken: string, selection: { sessionId: string; userId: string; tenantId: string }): Promise<ProviderOutcome<null>>
  getUser(accessToken: string): Promise<ProviderOutcome<AuthUser>>
  refreshSession(refreshToken: string): Promise<ProviderOutcome<{ session: AuthSession; user: AuthUser }>>
  // Emails a recovery link that comes back to `redirectTo` with a token hash. Answers ok for unknown emails too.
  requestRecovery(email: string, redirectTo: string): Promise<ProviderOutcome<null>>
  // Exchanges an invitation or recovery link (single use, it expires) for a session.
  verifyEmailLink(tokenHash: string, type: EmailLinkType): Promise<ProviderOutcome<{ session: AuthSession; user: AuthUser }>>
  updatePassword(accessToken: string, password: string): Promise<ProviderOutcome<null>>
  // Revokes the refresh tokens of the session behind `accessToken` (this terminal only).
  revokeSession(accessToken: string): Promise<ProviderOutcome<null>>
}
