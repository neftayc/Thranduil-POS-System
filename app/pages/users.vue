<script setup lang="ts">
import type { CreateUserResult, UserRole, UserRow } from '../../layers/core/server/contexts/identity'

definePageMeta({ permission: 'users.manage' })

const users = ref<UserRow[]>([])
const message = ref('')
const failed = ref(false)
const loading = ref(false)

const form = reactive<{ email: string; full_name: string; role: UserRole }>({
  email: '',
  full_name: '',
  role: 'cashier'
})

const membershipLabels: Record<UserRow['status'], string> = {
  active: 'Activo',
  pending: 'Pendiente de activar',
  inactive: 'Inactivo'
}
const roleLabels: Record<UserRole, string> = { owner: 'Dueño', manager: 'Encargado', cashier: 'Cajero' }

const resetForm = () => {
  form.email = ''
  form.full_name = ''
  form.role = 'cashier'
}

const loadUsers = async () => {
  message.value = ''
  failed.value = false
  try {
    const data = await $fetch<{ users: UserRow[] }>('/api/admin/users', {
      method: 'GET'
    })
    users.value = data.users || []
  } catch (err: any) {
    failed.value = true
    message.value = err?.data?.statusMessage || err?.message || 'No se pudo cargar usuarios.'
  }
}

const sendInvitation = async (input: { email: string; role: UserRole; full_name?: string }, fromForm = false) => {
  message.value = ''
  failed.value = false
  loading.value = true
  try {
    const res = await $fetch<CreateUserResult>('/api/admin/create-user', {
      method: 'POST',
      body: input
    })

    if (fromForm) resetForm()
    await loadUsers()
    if (failed.value) return
    if (res.status === 'invited') message.value = 'Invitación enviada por correo.'
    else if (res.status === 'added') message.value = 'Usuario agregado al negocio. Puede entrar con su cuenta existente.'
    else message.value = 'El usuario ya pertenece a este negocio.'
  } catch (err: any) {
    failed.value = true
    message.value = err?.data?.statusMessage || 'No se pudo enviar la invitación.'
  } finally {
    loading.value = false
  }
}

const updateRole = async (userId: string, role: string) => {
  message.value = ''
  failed.value = false
  try {
    await $fetch('/api/admin/update-role', {
      method: 'POST',
      body: {
        user_id: userId,
        role
      }
    })
    await loadUsers()
    if (!failed.value) message.value = 'Rol actualizado.'
  } catch (err: any) {
    failed.value = true
    message.value = err?.data?.statusMessage || err?.message || 'No se pudo actualizar el rol.'
  }
}

const onRoleChange = (event: Event, userId: string) => {
  const target = event.target as HTMLSelectElement | null
  if (!target) return
  updateRole(userId, target.value)
}

// Sessions opened from /vincular so Claude can sell as a given seller.
const claudeSessions = ref<any[]>([])
const sessionsMessage = ref('')
const loadClaudeSessions = async () => {
  try {
    const data = await $fetch<{ sessions: any[] }>('/api/agent/sessions')
    claudeSessions.value = data.sessions || []
    sessionsMessage.value = ''
  } catch (err: any) {
    sessionsMessage.value = err?.data?.statusMessage || 'No se pudieron cargar las sesiones de Claude.'
  }
}
const revokeClaudeSession = async (id: string) => {
  try {
    const res = await $fetch<{ supabase_signed_out: boolean }>('/api/agent/sessions/revoke', { method: 'POST', body: { id } })
    sessionsMessage.value = res.supabase_signed_out
      ? 'Sesión revocada. Claude ya no puede vender con ella.'
      : 'Sesión revocada en el POS (Claude ya no puede vender con ella). No se pudo cerrar la sesión en Supabase; quedó registrado.'
    await loadClaudeSessions()
  } catch (err: any) {
    sessionsMessage.value = err?.data?.statusMessage || 'No se pudo revocar la sesión.'
  }
}
const formatSessionDate = (ms: number) => formatDateTime(ms, { fields: DATE_FIELDS.numericDateTime })

onMounted(() => {
  loadUsers()
  loadClaudeSessions()
})
</script>

<template>
  <div class="space-y-6">
    <section class="ui-card">
      <h2 class="ui-heading">Gestión de usuarios</h2>
      <p class="ui-subtitle">Invita a personas a tu negocio. Cada persona necesita un correo al que pueda acceder para crear su contraseña.</p>

      <form @submit.prevent="sendInvitation({ ...form }, true)">
        <div class="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          <div>
            <label class="ui-label" for="invite-name">Nombre completo</label>
            <input id="invite-name" v-model="form.full_name" class="ui-input" type="text" placeholder="Nombre del empleado" />
          </div>
          <div>
            <label class="ui-label" for="invite-email">Correo</label>
            <input id="invite-email" v-model="form.email" class="ui-input" type="email" placeholder="correo@tienda.com" maxlength="254" required />
          </div>
          <div>
            <label class="ui-label" for="invite-role">Rol</label>
            <select id="invite-role" v-model="form.role" class="ui-select">
              <option v-for="(label, role) in roleLabels" :key="role" :value="role">{{ label }}</option>
            </select>
          </div>
        </div>

        <div class="mt-5 flex flex-wrap gap-3">
          <button class="ui-btn" type="submit" :disabled="loading">Enviar invitación</button>
          <button class="ui-btn-secondary" type="button" @click="resetForm">Limpiar</button>
        </div>
      </form>

      <div
        v-if="message"
        class="mt-4"
        :class="failed ? 'ui-alert-error' : 'ui-alert'"
        role="status"
      >
        {{ message }}
      </div>
    </section>

    <section class="ui-card">
      <h2 class="ui-heading">Usuarios registrados</h2>
      <p class="ui-subtitle">Administra permisos por perfil.</p>

      <div class="ui-table-wrap mt-5">
        <table class="ui-table">
          <thead>
            <tr>
              <th>Nombre</th>
              <th>Correo</th>
              <th>Rol</th>
              <th>Estado</th>
              <th>Creado</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="user in users" :key="user.id">
              <td class="font-semibold text-slate-800">{{ user.profile?.full_name || '-' }}</td>
              <td>{{ user.email || '-' }}</td>
              <td>
                <select
                  :value="user.profile?.role || 'cashier'"
                  class="ui-select w-36"
                  @change="onRoleChange($event, user.id)"
                >
                  <option v-for="(label, role) in roleLabels" :key="role" :value="role">{{ label }}</option>
                </select>
              </td>
              <td>
                {{ membershipLabels[user.status] }}
                <button
                  v-if="user.status === 'pending' && user.email && user.profile"
                  class="ui-btn-secondary"
                  type="button"
                  :disabled="loading"
                  @click="sendInvitation({ email: user.email, role: user.profile.role })"
                >Reenviar invitación</button>
              </td>
              <td>{{ formatDate(user.created_at, { fields: DATE_FIELDS.numericDate }) }}</td>
            </tr>
          </tbody>
        </table>
      </div>

      <p v-if="!users.length" class="ui-empty-state mt-4">Sin usuarios aún.</p>
    </section>

    <section class="ui-card">
      <h2 class="ui-heading">Sesiones de Claude (ventas por voz)</h2>
      <p class="ui-subtitle">Vinculaciones aprobadas por cada vendedor en /vincular. Vencen al final de la jornada.</p>
      <div class="ui-table-wrap mt-5">
        <table class="ui-table">
          <thead>
            <tr>
              <th>Vendedor</th>
              <th>Rol</th>
              <th>Inicio</th>
              <th>Vence</th>
              <th>Estado</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="session in claudeSessions" :key="session.id">
              <td class="font-semibold text-slate-800">{{ session.name }}</td>
              <td>{{ session.role }}</td>
              <td>{{ formatSessionDate(session.created_at) }}</td>
              <td>{{ formatSessionDate(session.expires_at) }}</td>
              <td>{{ session.active ? 'Activa' : session.revoked_at ? 'Revocada' : 'Vencida' }}</td>
              <td>
                <button v-if="session.active" class="ui-btn-secondary" @click="revokeClaudeSession(session.id)">Revocar</button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <p v-if="!claudeSessions.length" class="ui-empty-state mt-4">Sin sesiones de Claude.</p>
      <div v-if="sessionsMessage" class="ui-alert mt-4">{{ sessionsMessage }}</div>
    </section>
  </div>
</template>
