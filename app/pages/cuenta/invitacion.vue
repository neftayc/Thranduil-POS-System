<script setup lang="ts">
definePageMeta({ layout: 'blank' })

const tokenHash = ref('')
const loading = ref(false)
const message = ref('')

onMounted(() => {
  tokenHash.value = new URLSearchParams(window.location.hash.slice(1)).get('token_hash') ?? ''
  if (!tokenHash.value) message.value = 'El enlace de invitación no es válido.'
})

const acceptInvitation = async () => {
  if (!tokenHash.value || loading.value) return
  loading.value = true
  message.value = ''
  try {
    await $fetch('/api/auth/confirm', { method: 'POST', body: { tokenHash: tokenHash.value } })
    announceSessionChange()
    reloadNuxtApp({ path: '/cuenta/clave' })
  } catch (err: unknown) {
    if ((err as { statusCode?: number }).statusCode === 400) {
      await navigateTo('/login?enlace=invalido', { replace: true })
    } else {
      message.value = 'No se pudo verificar la invitación. Intenta de nuevo.'
    }
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <section class="ui-card mx-auto w-full max-w-xl p-6 sm:p-8">
    <h2 class="ui-heading">Invitación a Thranduil</h2>
    <p class="ui-subtitle">Acepta la invitación para crear tu contraseña y entrar a tu negocio.</p>
    <button v-if="tokenHash" class="ui-btn mt-5" type="button" :disabled="loading" @click="acceptInvitation">
      {{ loading ? 'Verificando…' : 'Aceptar invitación' }}
    </button>
    <p v-if="message" class="ui-alert-error mt-4" role="alert">{{ message }}</p>
  </section>
</template>
