<script setup lang="ts">
import { useSchoolOrder } from '~/composables/utiles/useSchoolOrder'

// Tabs of the dashboard: every active list or the selected one.
const { tab, analysis } = useSchoolOrder()

const tabClass = (active: boolean) =>
  active ? 'bg-indigo-600 text-white shadow-sm' : 'text-slate-500 hover:text-slate-800'
</script>

<template>
  <div class="flex gap-2 rounded-xl border border-slate-200 bg-white p-1 shadow-xs w-fit">
    <button class="rounded-lg px-4 py-2 text-sm font-semibold transition-all" :class="tabClass(tab === 'global')" @click="tab = 'global'">
      🌐 Todas las listas activas
    </button>
    <button
      class="rounded-lg px-4 py-2 text-sm font-semibold transition-all"
      :class="tabClass(tab === 'detail')"
      :disabled="!analysis"
      @click="analysis && (tab = 'detail')"
    >
      📋 Detalle de lista seleccionada
    </button>
  </div>
</template>
