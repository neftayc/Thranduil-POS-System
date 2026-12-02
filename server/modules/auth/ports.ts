export type AuthUser = {
  id: string
  email: string | null
}

export type AuthSession = {
  access_token: string
  refresh_token: string
  expires_in?: number | null
}

export type SignInResult = {
  session: AuthSession
  user: AuthUser
  role: string
}

export type SignUpResult = {
  session: AuthSession | null
  needsEmailConfirmation: boolean
  message: string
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

export type RoleOutcome =
  | { status: 'ok'; role: string }
  | { status: 'missing' }
  | { status: 'unavailable'; reason: string }

export type AuthRepository = {
  signIn(email: string, password: string): Promise<{ session: AuthSession; user: AuthUser }>
  signUp(input: { email: string; password: string; fullName: string }): Promise<{ session: AuthSession | null }>
  resolveRole(accessToken: string): Promise<RoleOutcome>
  getUser(accessToken: string): Promise<ProviderOutcome<AuthUser>>
  refreshSession(refreshToken: string): Promise<ProviderOutcome<{ session: AuthSession; user: AuthUser }>>
  // Revokes the refresh tokens of the session behind `accessToken` (this terminal only).
  revokeSession(accessToken: string): Promise<ProviderOutcome<null>>
}
