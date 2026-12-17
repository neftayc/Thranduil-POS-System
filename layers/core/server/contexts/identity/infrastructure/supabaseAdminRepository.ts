import { createError } from 'h3'
import type { User } from '@supabase/supabase-js'

import type { AdminRepository, UserRole, UserRow } from '../application/usersPorts'
import { getSupabaseAdminClient } from '../../../utils/supabase'
import { makeSupabaseAuthRepository } from './supabaseAuthRepository'

const allowedRoles = new Set<UserRole>(['owner', 'manager', 'cashier'])

export const makeSupabaseAdminRepository = (): AdminRepository => {
  const supabase = getSupabaseAdminClient()
  const findUser = async (email: string): Promise<string | null> => {
    const { data, error } = await supabase.rpc('user_id_by_email', { p_email: email })
    if (error) throw createError({ statusCode: 503, statusMessage: 'No se pudo consultar el correo. Intenta de nuevo.' })
    return data
  }

  return {
    async listUsers(tenantId: string): Promise<{ users: UserRow[] }> {
      const { data: members, error: membersError } = await supabase
        .from('memberships')
        .select('user_id, role, active, invitation_pending')
        .eq('tenant_id', tenantId)
      if (membersError) throw createError({ statusCode: 500, statusMessage: membersError.message })

      const ids = (members || []).map((m) => m.user_id)
      const { data: profiles, error: profileError } = ids.length
        ? await supabase.from('profiles').select('id, full_name').in('id', ids)
        : { data: [], error: null }
      if (profileError) throw createError({ statusCode: 500, statusMessage: profileError.message })

      const names = new Map((profiles || []).map((p) => [p.id, p.full_name]))
      const membersById = new Map((members || []).map((member) => [member.user_id, member]))
      const authUsers: User[] = []
      let page: number | null = 1
      while (page && authUsers.length < ids.length) {
        const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: 200 })
        if (error) throw createError({ statusCode: 503, statusMessage: 'No se pudo cargar usuarios. Intenta de nuevo.' })
        for (const user of data.users) {
          if (membersById.has(user.id)) authUsers.push(user)
        }
        page = data.nextPage ? page + 1 : null
      }

      const result: UserRow[] = authUsers.flatMap((user) => {
        const member = membersById.get(user.id)
        if (!member) return []
        return [{
          id: user.id,
          email: user.email ?? null,
          created_at: user.created_at,
          last_sign_in_at: user.last_sign_in_at ?? null,
          status: member.invitation_pending ? 'pending' : member.active ? 'active' : 'inactive',
          profile: { id: user.id, full_name: names.get(user.id) ?? null, role: member.role }
        }]
      })

      return { users: result }
    },

    async createUser(tenantId, { email, full_name, role }, origin) {
      let id = await findUser(email)
      let invitationSent = false
      const redirectTo = `${origin}/cuenta/invitacion`
      if (!id) {
        const { data, error } = await supabase.auth.admin.inviteUserByEmail(email, { data: { full_name: full_name || null }, redirectTo })
        if (error) id = await findUser(email)
        else if (data.user) {
          id = data.user.id
          invitationSent = true
        }
        if (!id) throw createError({ statusCode: 503, statusMessage: 'No se pudo enviar la invitación. Intenta de nuevo.' })
      }

      const { data: status, error } = await supabase.rpc('prepare_user_membership', {
        p_tenant_id: tenantId, p_user_id: id, p_email: email, p_role: role
      })
      if (error) throw createError({ statusCode: 503, statusMessage: 'No se pudo registrar el acceso. Puedes reintentar con el mismo correo.' })

      if (status === 'added' || status === 'existing') return { id, status }
      if (status === 'inactive') throw createError({ statusCode: 409, statusMessage: 'El usuario ya tiene un acceso inactivo en este negocio' })
      if (invitationSent) return { id, status: 'invited' }

      // Supabase can resend an invite for an unconfirmed account. Once the link was
      // accepted, a recovery link lets the same person finish setting their password.
      if (status === 'invite') {
        const result = await supabase.auth.admin.inviteUserByEmail(email, { redirectTo })
        if (!result.error) return { id, status: 'invited' }
      }
      if (status === 'recovery') {
        const result = await makeSupabaseAuthRepository().requestRecovery(email, `${origin}/api/auth/confirm`)
        if (result.status === 'ok') return { id, status: 'invited' }
      }
      throw createError({ statusCode: 503, statusMessage: 'No se pudo enviar la invitación. Intenta de nuevo.' })
    },

    async updateRole(tenantId, input) {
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

