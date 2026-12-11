<script setup lang="ts">
// Full-screen page without the app shell.
definePageMeta({ layout: 'blank' })
// Business selector (D64): shown when the person belongs to several businesses and this terminal has none
// selected, or from «Cambiar negocio». The choice belongs to this terminal's session only.
const session = useSessionStore()
const message = ref('')
const pending = ref('')

const roleLabels: Record<string, string> = { owner: 'Dueño', manager: 'Encargado', cashier: 'Cajero' }

const choose = async (id: string) => {
  message.value = ''
  pending.value = id
  try {
    await session.selectTenant(id)
    announceSessionChange()
    // Full reload: no cart or screen state of the previous business survives the switch.
    reloadNuxtApp({ path: '/' })
  } catch (err: any) {
    message.value = err?.data?.statusMessage || 'No se pudo cambiar de negocio. Intenta de nuevo.'
  } finally {
    pending.value = ''
  }
}
</script>

<template>
  <section class="ui-card mx-auto w-full max-w-xl p-6 sm:p-8">
    <p class="text-xs font-semibold uppercase tracking-[0.2em] text-slate-400">Negocio</p>
    <h2 class="mt-2 text-3xl font-display text-slate-800">Elige dónde trabajar</h2>
    <p class="mt-2 text-sm text-slate-400">La elección vale solo para este equipo.</p>

    <div class="mt-6 grid gap-3">
      <button
        v-for="tenant in session.tenants"
        :key="tenant.id"
        class="ui-btn-secondary flex items-center justify-between"
        :disabled="!!pending"
        @click="choose(tenant.id)"
      >
        <span class="font-semibold">{{ tenant.name }}</span>
        <span class="text-xs text-slate-500">
          {{ pending === tenant.id ? 'Abriendo...' : tenant.id === session.tenantId ? 'Actual' : roleLabels[tenant.role] }}
        </span>
      </button>
    </div>
    <p v-if="message" class="mt-3 text-sm text-rose-500">{{ message }}</p>
  </section>
</template>
