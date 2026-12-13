<script setup lang="ts">
import { provideSchoolOrder } from '~/composables/utiles/useSchoolOrder'

// Útiles (papelería vertical): stock of the school lists (step 0) and the order built from a list, a photo or a typed
// list (steps 1–4), split into components/utiles (F9-T3).
const STEPS = ['Ingresar lista', 'Revisar pedido', 'Personalizar', 'Vista previa']

const { step, tab, analysis, error, dashLoading, loadDashboard } = provideSchoolOrder()

onMounted(loadDashboard)
</script>

<template>
  <div class="space-y-6 pb-16">
    <div class="rounded-2xl border border-slate-200 bg-white shadow-xs">
      <div class="flex flex-wrap items-center gap-4 border-b border-slate-100 px-6 py-5">
        <div class="flex h-12 w-12 items-center justify-center rounded-xl bg-indigo-600 shadow-lg shadow-indigo-900/20">
          <UIcon name="i-lucide-backpack" class="size-6 text-white" />
        </div>
        <div>
          <h2 class="text-lg font-extrabold text-slate-800">Módulo de Útiles Escolares</h2>
          <p class="text-sm text-slate-500">Arma pedidos escolares inteligentes con stock en tiempo real</p>
        </div>
      </div>

      <div v-if="step > 0" class="flex items-center gap-0 overflow-x-auto px-6 py-4">
        <template v-for="(label, idx) in STEPS" :key="label">
          <div class="flex min-w-0 items-center gap-2">
            <div
              class="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold transition-all"
              :class="step > idx + 1 ? 'bg-indigo-600 text-white' : step === idx + 1 ? 'bg-indigo-600 text-white ring-4 ring-indigo-100' : 'bg-slate-100 text-slate-400'"
            >
              <UIcon v-if="step > idx + 1" name="i-lucide-check" class="size-4" />
              <span v-else>{{ idx + 1 }}</span>
            </div>
            <span
              class="hidden text-xs font-semibold sm:block"
              :class="step === idx + 1 ? 'text-indigo-700' : step > idx + 1 ? 'text-indigo-400' : 'text-slate-400'"
            >{{ label }}</span>
          </div>
          <div v-if="idx < STEPS.length - 1" class="mx-2 h-px flex-1 bg-slate-200" />
        </template>
      </div>
    </div>

    <div v-if="step === 0" class="space-y-6">
      <UtilesListSelector />
      <div v-if="error" class="rounded-xl bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700 border border-rose-200">{{ error }}</div>
      <div v-if="dashLoading" class="flex items-center justify-center p-12">
        <UIcon name="i-lucide-loader-circle" class="size-8 animate-spin text-indigo-500" />
      </div>
      <UtilesAllListsStock v-else-if="tab === 'global'" />
      <UtilesListStockAnalysis v-else-if="analysis" />
    </div>
    <UtilesPhotoListReader v-else-if="step === 1" />
    <UtilesListMatchReview v-else-if="step === 2" />
    <UtilesOrderPackaging v-else-if="step === 3" />
    <UtilesOrderPreview v-else-if="step === 4" />
  </div>
</template>
