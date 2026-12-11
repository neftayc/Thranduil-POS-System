<script setup lang="ts">
import { formatQty, type CategoryProfitabilitySummary } from '~/composables/reports/productProfitability'

defineProps<{ rows: CategoryProfitabilitySummary[]; uncategorizedCount: number }>()
</script>

<template>
  <section class="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
    <div class="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h3 class="text-base font-bold text-slate-800">Rentabilidad por categoria</h3>
        <p class="text-xs text-slate-500">
          {{ formatQty(uncategorizedCount) }} productos visibles no tienen categoria asignada.
        </p>
      </div>
      <p class="text-xs font-medium text-slate-500">
        Categorias visibles: {{ formatQty(rows.length) }}
      </p>
    </div>

    <div class="mt-3 overflow-x-auto">
      <table class="min-w-full divide-y divide-slate-200 text-sm">
        <thead class="bg-slate-50">
          <tr>
            <th class="px-4 py-3 text-left font-bold text-slate-600">Categoria</th>
            <th class="px-4 py-3 text-right font-bold text-slate-600">Productos</th>
            <th class="px-4 py-3 text-right font-bold text-slate-600">Compras</th>
            <th class="px-4 py-3 text-right font-bold text-slate-600">Ventas</th>
            <th class="px-4 py-3 text-right font-bold text-slate-600">Balance</th>
            <th class="px-4 py-3 text-right font-bold text-slate-600">Stock valorizado</th>
            <th class="px-4 py-3 text-right font-bold text-slate-600">Capital pendiente</th>
            <th class="px-4 py-3 text-right font-bold text-slate-600">Ganancia / Perdida</th>
          </tr>
        </thead>
        <tbody class="divide-y divide-slate-100">
          <tr v-if="!rows.length">
            <td colspan="8" class="px-4 py-6 text-center text-sm font-medium text-slate-400">
              No hay categorias para los filtros actuales.
            </td>
          </tr>
          <tr v-for="category in rows" :key="category.category">
            <td class="px-4 py-3 font-semibold text-slate-700">{{ category.category }}</td>
            <td class="px-4 py-3 text-right text-slate-600">{{ formatQty(category.total_products) }}</td>
            <td class="px-4 py-3 text-right font-medium text-slate-700">{{ formatMoney(category.purchases_total) }}</td>
            <td class="px-4 py-3 text-right font-medium text-slate-700">{{ formatMoney(category.sales_total) }}</td>
            <td
              class="px-4 py-3 text-right font-semibold"
              :class="category.balance_total >= 0 ? 'text-emerald-600' : 'text-rose-600'"
            >
              {{ formatMoney(category.balance_total) }}
            </td>
            <td class="px-4 py-3 text-right text-slate-600">{{ formatMoney(category.inventory_value_total) }}</td>
            <td class="px-4 py-3 text-right text-slate-600">{{ formatMoney(category.capital_pending_total) }}</td>
            <td class="px-4 py-3 text-right text-xs text-slate-500">
              {{ formatQty(category.profitable) }} / {{ formatQty(category.loss) }}
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </section>
</template>
