<script setup lang="ts">
// Full-screen page without the app shell.
definePageMeta({ layout: 'blank' })
// Invitation and recovery both open this page with a verified Auth session.
const password = ref('')
const confirm = ref('')
const message = ref('')
const loading = ref(false)

const submit = async () => {
  message.value = ''
  if (password.value !== confirm.value) {
    message.value = 'Las contraseñas no coinciden.'
    return
  }
  loading.value = true
  try {
    const result = await $fetch<{ signInRequired?: boolean }>('/api/auth/password', { method: 'POST', body: { password: password.value } })
    announceSessionChange()
    reloadNuxtApp({ path: result.signInRequired ? '/login?clave=actualizada' : '/' })
  } catch (err: any) {
    message.value = err?.data?.statusMessage || 'No se pudo guardar la contraseña.'
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <section class="ui-card mx-auto w-full max-w-xl p-6 sm:p-8">
    <p class="text-xs font-semibold uppercase tracking-[0.2em] text-slate-400">Cuenta</p>
    <h2 class="mt-2 text-3xl font-display text-slate-800">Crea tu contraseña</h2>

    <div class="mt-4">
      <label class="ui-label">Contraseña nueva</label>
      <input v-model="password" type="password" class="ui-input" placeholder="Mínimo 6 caracteres" />
    </div>
    <div class="mt-4">
      <label class="ui-label">Repite la contraseña</label>
      <input v-model="confirm" type="password" class="ui-input" />
    </div>

    <button class="ui-btn mt-6 w-full" :disabled="loading" @click="submit">
      {{ loading ? 'Guardando...' : 'Guardar y entrar' }}
    </button>
    <p v-if="message" class="mt-3 text-sm text-rose-500">{{ message }}</p>
  </section>
</template>
