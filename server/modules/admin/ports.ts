export type UserRole = 'owner' | 'manager' | 'cashier'

export type Profile = {
  id: string
  full_name: string | null
  role: UserRole
}

export type UserRow = {
  id: string
  email: string | null
  created_at: string
  last_sign_in_at?: string | null
  profile?: Profile | null
}

export type CreateUserInput = {
  email: string
  password?: string
  full_name?: string
  role?: UserRole
}

export type UpdateRoleInput = {
  currentUserId: string
  user_id: string
  role: UserRole
}

// Users of one business: its memberships (F2). The role is the membership's, not the profile's.
export type AdminRepository = {
  listUsers(tenantId: string): Promise<{ users: UserRow[] }>
  createUser(tenantId: string, input: CreateUserInput, redirectTo: string): Promise<{ id: string; invited: boolean }>
  updateRole(tenantId: string, input: UpdateRoleInput): Promise<{ ok: true }>
}

