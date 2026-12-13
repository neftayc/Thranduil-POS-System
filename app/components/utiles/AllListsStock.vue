<script setup lang="ts">
import { useSchoolOrder } from '~/composables/utiles/useSchoolOrder'

// Every active list with linked products: price range, stock coverage and how many complete sets can be sold.
const { allLists, viewList, step } = useSchoolOrder()

const badgeClass = (badge: string) =>
  badge.includes('retorno') ? 'bg-emerald-100 text-emerald-700'
    : badge.includes('restock') ? 'bg-amber-100 text-amber-700'
      : badge.includes('Alta') ? 'bg-rose-100 text-rose-700'
        : 'bg-indigo-100 text-indigo-700'
</script>

<template>
  <div class="space-y-4">
    <div class="flex items-center justify-between">
      <h3 class="text-lg font-bold text-slate-800">Listas Disponibles (Stock Activo)</h3>
      <button class="ui-btn-secondary" @click="step = 1">Crear pedido con IA/Texto</button>
    </div>

    <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      <div
        v-for="list in allLists"
        :key="list.id"
        class="group rounded-2xl border border-slate-200 bg-white p-5 shadow-xs transition hover:border-indigo-300 hover:shadow-md cursor-pointer relative"
        @click="viewList(list.id)"
      >
        <div
          v-if="list.badge"
          class="absolute -top-3 left-4 rounded-full px-3 py-1 text-xs font-black uppercase tracking-wider shadow-xs"
          :class="badgeClass(list.badge)"
        >
          {{ list.badge }}
        </div>

        <div class="mt-2 space-y-1">
          <p class="text-xs font-bold text-indigo-600 uppercase">{{ list.institution_name }}</p>
          <h4 class="text-base font-extrabold text-slate-800">{{ list.grade_name }} - {{ list.section_name }} ({{ list.year }})</h4>
        </div>

        <div class="mt-5 grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-3 text-sm">
          <div class="col-span-2">
            <p class="text-xs text-slate-500 font-medium h-4">Rango de Precios</p>
            <div class="flex items-center gap-1.5 mt-1">
              <span class="font-bold text-slate-800 text-base">{{ formatMoney(list.price_min) }}</span>
              <span class="text-slate-400 text-xs">a</span>
              <span class="font-bold text-slate-800 text-base">{{ formatMoney(list.price_max) }}</span>
            </div>
          </div>
          <div class="col-span-2 border-t border-slate-200/60 mt-1" />
          <div>
            <p class="text-xs text-slate-500 font-medium">Cobertura stock</p>
            <p class="font-bold text-slate-800">{{ list.coverage_pct.toFixed(0) }}% ítems listos</p>
          </div>
          <div>
            <p class="text-xs text-slate-500 font-medium">Puedes vender</p>
            <p class="font-bold text-slate-800">{{ list.completable_sets }} listas completas x {{ formatMoney(list.total_price) }}</p>
            <p class="text-[11px] text-slate-400">(considera hasta 20% de faltantes)</p>
          </div>
          <div class="col-span-2 border-t border-slate-200/60 pt-2">
            <p class="text-xs text-slate-500 font-medium">Valor realizable estimado</p>
            <p class="text-lg font-black text-emerald-600">{{ formatMoney(list.realizable_value) }}</p>
          </div>
        </div>
        <button class="mt-4 w-full rounded-lg bg-indigo-50 py-2.5 text-sm font-semibold text-indigo-700 transition group-hover:bg-indigo-600 group-hover:text-white">
          Ver Detalle y Pedir →
        </button>
      </div>
    </div>
    <p v-if="!allLists.length" class="ui-empty-state">No hay listas activas con productos vinculados.</p>
  </div>
</template>
