<script setup lang="ts">
import { provideSchoolRestock } from '~/composables/stockAi/useSchoolRestock'

// Compra Escolar: owner or manager (purchases.register, §10.1); the APIs enforce it too.
definePageMeta({ permission: 'purchases.register' });

// Three tabs (F9-T9): school purchase (papelería, components/stock-ai/SchoolRestock*), supplier quotes and the
// sales-based restock (core purchases).
type StockAiTab = 'alerta' | 'cotizaciones' | 'sugeridos'

const route = useRoute()
const router = useRouter()

const normalizeTab = (value: unknown): StockAiTab => {
  const raw = String(value || '').trim().toLowerCase()
  if (raw === 'cotizaciones') return 'cotizaciones'
  if (raw === 'sugeridos') return 'sugeridos'
  return 'alerta'
}

const activeTab = computed<StockAiTab>(() => normalizeTab(route.query.tab))

const tabClass = (tab: StockAiTab) =>
  activeTab.value === tab
    ? 'rounded-xl border border-indigo-300 bg-indigo-50 px-4 py-2 text-sm font-bold text-indigo-700'
    : 'rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-600 hover:border-indigo-200 hover:text-indigo-700'

const setTab = async (tab: StockAiTab) => {
  const query = { ...route.query } as Record<string, any>
  if (tab === 'alerta') {
    delete query.tab
  } else {
    query.tab = tab
  }
  await router.replace({ query })
}

const { load } = provideSchoolRestock()

onMounted(load)
</script>

<template>
  <div class="space-y-6 pb-24 xl:pb-8">
    <section class="relative overflow-hidden rounded-2xl border border-indigo-100 bg-white p-6 shadow-xs">
      <div class="absolute -top-10 -right-16 h-40 w-40 rounded-full bg-indigo-100/70 blur-3xl" />
      <div class="relative z-10 flex flex-wrap items-start justify-between gap-4">
        <div class="max-w-3xl">
          <p class="text-xs font-extrabold uppercase tracking-[0.2em] text-indigo-500">Abastecimiento</p>
          <h2 class="mt-2 text-2xl font-extrabold text-slate-800">
            Informe de compra inmediata por stock
          </h2>
          <p class="mt-2 text-sm text-slate-500">
            Esta alerta sugiere compra cuando el stock actual esté por debajo del mínimo global definido.
          </p>
        </div>
        <NuxtLink to="/purchases" class="ui-btn-secondary">
          Ir a compras
        </NuxtLink>
      </div>
    </section>

    <section class="ui-card">
      <div class="flex flex-wrap gap-2">
        <button type="button" :class="tabClass('alerta')" @click="setTab('alerta')">
          Alerta inmediata
        </button>
        <button type="button" :class="tabClass('cotizaciones')" @click="setTab('cotizaciones')">
          Cotizaciones
        </button>
        <button type="button" :class="tabClass('sugeridos')" @click="setTab('sugeridos')">
          Sugeridos por ventas
        </button>
      </div>
      <p class="mt-3 text-xs font-medium text-slate-500">
        Todo el flujo ahora está dentro de esta vista (`/stock-ai`).
      </p>
    </section>

    <StockAiSchoolRestockView v-if="activeTab === 'alerta'" />
    <StockAiQuotesView v-else-if="activeTab === 'cotizaciones'" />
    <StockAiSalesSuggestedView v-else />
  </div>
</template>
