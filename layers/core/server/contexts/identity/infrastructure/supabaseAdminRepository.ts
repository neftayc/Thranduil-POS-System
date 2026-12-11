import { createError } from 'h3'

import type { AdminRepository, CreateUserInput, Profile, UpdateRoleInput, UserRole, UserRow } from '../application/usersPorts'
import { getSupabaseAdminClient } from '../../../utils/supabase'

const allowedRoles = new Set<UserRole>(['owner', 'manager', 'cashier'])

export const makeSupabaseAdminRepository = (): AdminRepository => {
  const supabase = getSupabaseAdminClient()

  return {
    async listUsers(tenantId: string): Promise<{ users: UserRow[] }> {
      const { data: members, error: membersError } = await supabase
        .from('memberships')
        .select('user_id, role')
        .eq('tenant_id', tenantId)
      if (membersError) throw createError({ statusCode: 500, statusMessage: membersError.message })

      const ids = (members || []).map((m) => m.user_id)
      const { data: profiles, error: profileError } = ids.length
        ? await supabase.from('profiles').select('id, full_name').in('id', ids)
        : { data: [], error: null }
      if (profileError) throw createError({ statusCode: 500, statusMessage: profileError.message })

      const names = new Map((profiles || []).map((p) => [p.id, p.full_name]))
      const profileMap = new Map<string, Profile>(
        (members || []).map((m) => [m.user_id, { id: m.user_id, full_name: names.get(m.user_id) ?? null, role: m.role }])
      )

      const { data: usersData, error: usersError } = await supabase.auth.admin.listUsers({ page: 1, perPage: 200 })
      if (usersError) {
        throw createError({ statusCode: 500, statusMessage: usersError.message })
      }

      const result: UserRow[] = usersData.users.filter((u) => profileMap.has(u.id)).map((u) => ({
        id: u.id,
        email: u.email ?? null,
        created_at: u.created_at,
        last_sign_in_at: u.last_sign_in_at ?? null,
        profile: profileMap.get(u.id) || null
      }))

      return { users: result }
    },

    // Adds a person to the business (F2). An email that already has an account (another business, or a retry after a
    // partial failure) only gets the membership. A new one is created with the given password or, without one,
    // invited by email; the invitation link comes back to `redirectTo`.
    async createUser(tenantId: string, input: CreateUserInput, redirectTo: string): Promise<{ id: string; invited: boolean }> {
      const email = String(input?.email || '').trim()
      if (!email) throw createError({ statusCode: 400, statusMessage: 'Correo obligatorio' })
      const role: UserRole = input.role && allowedRoles.has(input.role) ? input.role : 'cashier'

      const { data: existingId, error: lookupError } = await supabase.rpc('user_id_by_email', { p_email: email })
      if (lookupError) throw createError({ statusCode: 500, statusMessage: lookupError.message })

      let id = existingId as string | null
      const invited = !id && !input.password
      if (!id) {
        const metadata = { full_name: input.full_name || null }
        const { data, error } = input.password
          ? await supabase.auth.admin.createUser({ email, password: input.password, email_confirm: true, user_metadata: metadata })
          : await supabase.auth.admin.inviteUserByEmail(email, { data: metadata, redirectTo })
        if (error || !data.user) {
          throw createError({ statusCode: 500, statusMessage: error?.message || 'Error creando usuario' })
        }
        id = data.user.id
      }

      const { error: membershipError } = await supabase
        .from('memberships')
        .upsert({ tenant_id: tenantId, user_id: id, role, active: true }, { onConflict: 'tenant_id,user_id' })
      if (membershipError) throw createError({ statusCode: 500, statusMessage: membershipError.message })

      return { id, invited }
    },

    async updateRole(tenantId: string, input: UpdateRoleInput): Promise<{ ok: true }> {
      if (!input?.user_id || !input?.role || !allowedRoles.has(input.role)) {
        throw createError({ statusCode: 400, statusMessage: 'Datos inválidos' })
      }

      if (input.currentUserId === input.user_id && input.role !== 'owner') {
        throw createError({ statusCode: 400, statusMessage: 'No puedes quitar tu rol de owner' })
      }

      const { data: updated, error: updateError } = await supabase
        .from('memberships')
        .update({ role: input.role })
        .eq('tenant_id', tenantId)
        .eq('user_id', input.user_id)
        .select('user_id')
      if (updateError) {
        throw createError({ statusCode: 500, statusMessage: updateError.message })
      }
      if (!updated?.length) {
        throw createError({ statusCode: 404, statusMessage: 'Usuario no encontrado en este negocio' })
      }

      return { ok: true as const }
    }
  }
}

