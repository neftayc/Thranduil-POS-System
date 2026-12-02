import { createError } from 'h3'

import type { AdminRepository, CreateUserInput, Profile, UpdateRoleInput, UserRole, UserRow } from '../ports'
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
        email: u.email,
        created_at: u.created_at,
        last_sign_in_at: u.last_sign_in_at,
        profile: profileMap.get(u.id) || null
      }))

      return { users: result }
    },

    async createUser(tenantId: string, input: CreateUserInput): Promise<{ id: string }> {
      if (!input?.email || !input?.password) {
        throw createError({ statusCode: 400, statusMessage: 'Datos incompletos' })
      }

      const role: UserRole = input.role && allowedRoles.has(input.role) ? input.role : 'cashier'

      const { data: userData, error: createErrorUser } = await supabase.auth.admin.createUser({
        email: input.email,
        password: input.password,
        email_confirm: true,
        user_metadata: { full_name: input.full_name || null }
      })

      if (createErrorUser || !userData.user) {
        throw createError({ statusCode: 500, statusMessage: createErrorUser?.message || 'Error creando usuario' })
      }

      const { error: profileUpdateError } = await supabase
        .from('profiles')
        .update({ full_name: input.full_name || null })
        .eq('id', userData.user.id)
      if (profileUpdateError) {
        throw createError({ statusCode: 500, statusMessage: profileUpdateError.message })
      }

      const { error: membershipError } = await supabase
        .from('memberships')
        .insert({ tenant_id: tenantId, user_id: userData.user.id, role })
      if (membershipError) {
        throw createError({ statusCode: 500, statusMessage: membershipError.message })
      }

      return { id: userData.user.id }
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

