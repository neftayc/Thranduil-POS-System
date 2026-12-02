<script setup lang="ts">
import type { NuxtError } from '#app'

const props = defineProps<{ error: NuxtError }>()

const isUnavailable = computed(() => Number(props.error?.statusCode) === 503)
const title = computed(() => (isUnavailable.value ? 'Servicio no disponible por ahora' : 'Algo salió mal'))
const detail = computed(() => props.error?.statusMessage || props.error?.message || 'Error inesperado.')

// Retrying reloads the page so the session check runs again; the session cookies are kept.
const retry = () => {
  window.location.reload()
}

const goHome = () => clearError({ redirect: '/' })
</script>

<template>
  <div class="flex min-h-screen items-center justify-center bg-slate-50 px-4 text-slate-900">
    <div class="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <h1 class="text-lg font-semibold">{{ title }}</h1>
      <p class="mt-2 text-sm text-slate-600">{{ detail }}</p>
      <div class="mt-5 flex gap-3">
        <button
          type="button"
          class="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
          @click="isUnavailable ? retry() : goHome()"
        >
          {{ isUnavailable ? 'Reintentar' : 'Ir al inicio' }}
        </button>
      </div>
    </div>
  </div>
</template>
