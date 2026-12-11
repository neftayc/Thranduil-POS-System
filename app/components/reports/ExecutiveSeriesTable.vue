<script setup lang="ts">
type SeriesRow = {
  key: string
  label: string
  sales_total: number
  cost_total: number
  gross_profit_total: number
  margin_pct: number
  balance_total: number
}

defineProps<{
  title: string
  subtitle: string
  countLabel: string
  columnLabel: string
  emptyText: string
  rows: SeriesRow[]
}>()
</script>

<template>
  <section class="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
    <div class="flex flex-col gap-1 border-b border-slate-100 p-6 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h3 class="text-lg font-bold text-slate-800">{{ title }}</h3>
        <p class="text-sm font-medium text-slate-500">{{ subtitle }}</p>
      </div>
      <p class="text-xs font-semibold text-slate-500">
        {{ formatNumber(rows.length, { maxDecimals: 0 }) }} {{ countLabel }}
      </p>
    </div>
    <div class="overflow-x-auto">
      <table class="min-w-full divide-y divide-slate-200 text-sm">
        <thead class="bg-slate-50">
          <tr>
            <th class="px-4 py-3 text-left font-bold text-slate-600">{{ columnLabel }}</th>
            <th class="px-4 py-3 text-right font-bold text-slate-600">Ventas</th>
            <th class="px-4 py-3 text-right font-bold text-slate-600">Costo</th>
            <th class="px-4 py-3 text-right font-bold text-slate-600">Ganancia</th>
            <th class="px-4 py-3 text-right font-bold text-slate-600">Margen</th>
            <th class="px-4 py-3 text-right font-bold text-slate-600">Balance</th>
          </tr>
        </thead>
        <tbody class="divide-y divide-slate-100">
          <tr v-if="!rows.length">
            <td colspan="6" class="px-4 py-6 text-center text-sm font-medium text-slate-400">
              {{ emptyText }}
            </td>
          </tr>
          <tr v-for="row in rows" :key="row.key">
            <td class="px-4 py-3 font-semibold text-slate-700">{{ row.label }}</td>
            <td class="px-4 py-3 text-right font-medium text-slate-700">{{ formatMoney(row.sales_total) }}</td>
            <td class="px-4 py-3 text-right font-medium text-rose-600">{{ formatMoney(row.cost_total) }}</td>
            <td class="px-4 py-3 text-right font-semibold" :class="row.gross_profit_total >= 0 ? 'text-emerald-600' : 'text-rose-600'">
              {{ formatMoney(row.gross_profit_total) }}
            </td>
            <td class="px-4 py-3 text-right font-medium text-slate-700">{{ formatPercent(row.margin_pct) }}</td>
            <td class="px-4 py-3 text-right font-medium text-slate-700">{{ formatMoney(row.balance_total) }}</td>
          </tr>
        </tbody>
      </table>
    </div>
  </section>
</template>
