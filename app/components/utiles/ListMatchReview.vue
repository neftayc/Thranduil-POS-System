<script setup lang="ts">
import { useSchoolOrder, type OrderLine } from '~/composables/utiles/useSchoolOrder'

// Step 2: each requested item with the product found (or chosen among the options), its quantity and stock.
const { orderLines, validLines, orderTotal, step } = useSchoolOrder()

const stockBadge = (line: OrderLine) => {
  if (!line.selected) return { label: 'Sin match', cls: 'bg-rose-100 text-rose-700' }
  const avail = line.selected.stock_on_hand
  if (avail <= 0) return { label: 'Sin stock', cls: 'bg-rose-100 text-rose-700' }
  if (avail < line.qty) return { label: `Stock bajo (${avail})`, cls: 'bg-amber-100 text-amber-700' }
  return { label: '✓ Disponible', cls: 'bg-emerald-100 text-emerald-700' }
}
</script>

<template>
  <div class="space-y-4">
    <div class="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
      <div class="flex items-center justify-between px-6 py-4 border-b border-slate-100">
        <h3 class="font-bold text-slate-800">{{ orderLines.length }} ítems encontrados</h3>
        <span class="text-sm text-slate-500">Ajusta cantidades y selecciona productos</span>
      </div>

      <div class="divide-y divide-slate-100">
        <div v-for="(line, idx) in orderLines" :key="idx" class="px-6 py-4">
          <div class="flex flex-wrap items-start gap-3">
            <div class="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-xs font-bold text-slate-600">{{ idx + 1 }}</div>

            <div class="min-w-0 flex-1 space-y-3">
              <p class="text-xs text-slate-400 font-mono">{{ line.matched.raw }}</p>

              <div class="flex flex-wrap items-center gap-2">
                <div class="flex items-center gap-1 rounded-lg border border-slate-200 bg-white">
                  <button class="px-2 py-1.5 text-slate-500 hover:text-indigo-600 transition" @click="line.qty = Math.max(1, line.qty - 1)">−</button>
                  <input v-model.number="line.qty" type="number" min="1" class="w-12 text-center text-sm font-bold text-slate-800 outline-hidden">
                  <button class="px-2 py-1.5 text-slate-500 hover:text-indigo-600 transition" @click="line.qty++">+</button>
                </div>
                <span class="rounded-full px-2.5 py-0.5 text-xs font-semibold" :class="stockBadge(line).cls">{{ stockBadge(line).label }}</span>
              </div>

              <div v-if="line.selected || line.matched.alternatives.length" class="space-y-1">
                <button
                  v-if="line.matched.best_match"
                  class="w-full flex items-center justify-between gap-3 rounded-xl border-2 px-3 py-2.5 text-left transition-all"
                  :class="line.selected?.product_id === line.matched.best_match.product_id ? 'border-indigo-500 bg-indigo-50' : 'border-slate-200 bg-white hover:border-indigo-200'"
                  @click="line.selected = line.matched.best_match"
                >
                  <div>
                    <p class="text-sm font-semibold text-slate-800">{{ line.matched.best_match.name }}</p>
                    <p class="text-xs text-slate-500">{{ line.matched.best_match.unit }} · Stock: {{ line.matched.best_match.stock_on_hand }}</p>
                  </div>
                  <div class="text-right shrink-0">
                    <p class="text-sm font-bold text-indigo-700">{{ formatMoney(line.matched.best_match.sale_price) }}</p>
                    <p class="text-xs text-slate-400">c/u</p>
                  </div>
                </button>

                <div v-if="line.matched.alternatives.length" class="pl-4 space-y-1">
                  <p class="text-[11px] font-bold uppercase tracking-wide text-slate-400 mb-1">Otras opciones</p>
                  <button
                    v-for="alt in line.matched.alternatives"
                    :key="alt.product_id"
                    class="w-full flex items-center justify-between gap-3 rounded-lg border px-3 py-2 text-left transition-all"
                    :class="line.selected?.product_id === alt.product_id ? 'border-indigo-400 bg-indigo-50' : 'border-slate-200 bg-white hover:border-indigo-200'"
                    @click="line.selected = alt"
                  >
                    <div>
                      <p class="text-xs font-semibold text-slate-700">{{ alt.name }}</p>
                      <p class="text-[11px] text-slate-400">{{ alt.unit }} · Stock: {{ alt.stock_on_hand }}</p>
                    </div>
                    <p class="text-xs font-bold text-slate-600 shrink-0">{{ formatMoney(alt.sale_price) }}</p>
                  </button>
                </div>
              </div>
              <div
                v-if="!line.matched.best_match"
                class="flex items-center gap-1.5 rounded-xl border border-dashed border-rose-200 bg-rose-50 px-3 py-2.5 text-sm text-rose-600"
              >
                <UIcon name="i-lucide-circle-x" class="size-4 shrink-0" />
                No encontramos "{{ line.matched.requested_item }}" en stock. Puedes buscarlo manualmente en ventas.
              </div>
            </div>

            <div class="text-right shrink-0">
              <p class="text-xs text-slate-400">Subtotal</p>
              <p class="text-sm font-bold text-slate-800">{{ formatMoney((line.selected?.sale_price ?? 0) * line.qty) }}</p>
            </div>
          </div>
        </div>
      </div>

      <div class="flex items-center justify-between border-t border-slate-100 bg-slate-50 px-6 py-4">
        <span class="text-sm text-slate-500">{{ validLines.length }} de {{ orderLines.length }} ítems con producto asignado</span>
        <div class="text-right">
          <p class="text-xs text-slate-400 uppercase tracking-wide font-bold">Total estimado</p>
          <p class="text-2xl font-black text-indigo-700">{{ formatMoney(orderTotal) }}</p>
        </div>
      </div>
    </div>

    <div class="flex justify-between">
      <button class="ui-btn-secondary" @click="step = 1">← Volver</button>
      <button class="ui-btn h-11! px-8!" :disabled="!validLines.length" @click="step = 3">Personalizar empaque →</button>
    </div>
  </div>
</template>
