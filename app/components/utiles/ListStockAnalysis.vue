<script setup lang="ts">
import { useSchoolOrder, type Variant, type VariantLine } from '~/composables/utiles/useSchoolOrder'

// One list valued in its recommended, cheapest and dearest brand, with the stock of each item; it can be ordered
// as is.
const { analysis, variant, step, orderList } = useSchoolOrder()

const VARIANTS: { id: Variant; label: string }[] = [
  { id: 'economic', label: 'Económico' },
  { id: 'default', label: 'Recomendado' },
  { id: 'premium', label: 'Premium' }
]
const variantClass = (id: Variant) =>
  variant.value !== id ? 'text-slate-500 hover:text-slate-700'
    : id === 'default' ? 'bg-indigo-600 text-white shadow-md' : 'bg-white text-indigo-700 shadow-xs'

const metrics = computed(() => analysis.value!.metrics[variant.value])

const stockBadge = (line: VariantLine | undefined) => {
  const product = line?.linked_product
  if (!product) return { label: 'Pendiente', cls: 'bg-slate-100 text-slate-500' }
  if (line.match_status === 'ok') return { label: `✓ ${product.stock_on_hand} en stock`, cls: 'bg-emerald-100 text-emerald-700' }
  if (line.match_status === 'low') return { label: `Stock bajo (${product.stock_on_hand})`, cls: 'bg-amber-100 text-amber-700' }
  return { label: 'Sin stock (0)', cls: 'bg-rose-100 text-rose-700' }
}
</script>

<template>
  <div v-if="analysis" class="space-y-6">
    <div class="flex flex-wrap gap-4 items-center justify-between rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
      <div>
        <p class="text-sm font-bold text-indigo-600 uppercase">{{ analysis.list.institution_name }}</p>
        <h3 class="text-xl font-black text-slate-800">
          {{ analysis.list.grade_name }} - {{ analysis.list.section_name }} ({{ analysis.list.year }})
        </h3>
        <p v-if="analysis.list.notes" class="mt-1 text-sm text-slate-500">{{ analysis.list.notes }}</p>
      </div>
      <div class="flex gap-3">
        <button class="ui-btn-secondary" @click="step = 1">Crear manual con IA/Texto</button>
        <button class="ui-btn shadow-md" :disabled="metrics.coverage_pct === 0" @click="orderList">
          ⚡ Pedir esta lista ahora
        </button>
      </div>
    </div>

    <div class="flex justify-center -mb-2">
      <div class="flex bg-slate-100 p-1 rounded-xl w-full max-w-md">
        <button
          v-for="v in VARIANTS"
          :key="v.id"
          class="flex-1 rounded-lg py-2.5 text-sm font-semibold transition-all"
          :class="variantClass(v.id)"
          @click="variant = v.id"
        >
          <span class="flex flex-col items-center">
            <span class="text-xs font-bold uppercase tracking-wider opacity-80 mb-0.5">{{ v.label }}</span>
            <span class="font-black">{{ formatMoney(analysis.metrics[v.id].total_price) }}</span>
          </span>
        </button>
      </div>
    </div>

    <div class="grid grid-cols-2 lg:grid-cols-4 gap-4">
      <div class="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <p class="text-xs font-semibold uppercase tracking-wider text-slate-500">Valor de 1 lista</p>
        <p class="mt-1 text-2xl font-black text-slate-800">{{ formatMoney(metrics.total_price) }}</p>
      </div>
      <div class="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <p class="text-xs font-semibold uppercase tracking-wider text-slate-500">Cuántas Listas Puedes Vender</p>
        <p class="mt-1 text-2xl font-black text-indigo-600">
          {{ metrics.completable_sets }} <span class="text-lg font-bold text-slate-400">listas</span>
        </p>
        <p class="text-xs text-slate-400">Con tolerancia de 20% de faltantes</p>
      </div>
      <div class="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <p class="text-xs font-semibold uppercase tracking-wider text-slate-500">Cobertura de Stock</p>
        <p class="mt-1 text-2xl font-black" :class="metrics.coverage_pct > 80 ? 'text-emerald-600' : 'text-amber-500'">
          {{ metrics.coverage_pct.toFixed(0) }}% <span class="text-sm font-bold text-slate-400">ok</span>
        </p>
      </div>
      <div class="rounded-2xl border border-emerald-200 bg-emerald-50 p-5 shadow-xs">
        <p class="text-xs font-semibold uppercase tracking-wider text-emerald-600">Valor Realizable</p>
        <p class="mt-1 text-2xl font-black text-emerald-700">{{ formatMoney(metrics.realizable_value) }}</p>
        <p class="text-xs font-medium text-emerald-600/80">Si vendes el stock actual</p>
      </div>
    </div>

    <div class="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
      <div class="px-6 py-4 border-b border-slate-100 bg-slate-50">
        <h4 class="font-bold text-slate-800">{{ analysis.metrics.total_items }} Útiles Requeridos</h4>
      </div>
      <div class="overflow-x-auto">
        <table class="w-full text-left text-sm">
          <thead class="bg-white border-b border-slate-200 text-xs uppercase text-slate-500 font-bold">
            <tr>
              <th class="px-6 py-3">Útil Requerido</th>
              <th class="px-6 py-3">Cant</th>
              <th class="px-6 py-3">Producto Vinculado</th>
              <th class="px-6 py-3">Estado Stock</th>
              <th class="px-6 py-3 text-right">Precio Unit.</th>
              <th class="px-6 py-3 text-right">Subtotal</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-100">
            <tr v-for="item in analysis.items" :key="item.id" class="hover:bg-slate-50">
              <td class="px-6 py-4">
                <p class="font-semibold text-slate-800 max-w-xs truncate" :title="item.description">{{ item.description }}</p>
                <p v-if="item.notes" class="text-xs text-slate-400 mt-0.5">{{ item.notes }}</p>
              </td>
              <td class="px-6 py-4 font-bold text-slate-800">{{ item.qty }}</td>
              <td class="px-6 py-4">
                <div v-if="item.variants[variant]?.linked_product">
                  <p class="font-semibold text-indigo-600 truncate max-w-[200px]" :title="item.variants[variant].linked_product!.name">
                    {{ item.variants[variant].linked_product!.name }}
                  </p>
                  <p class="text-xs text-slate-500">{{ item.variants[variant].linked_product!.brand || 'Genérico' }}</p>
                </div>
                <span v-else class="inline-flex items-center gap-1 text-xs text-amber-500 font-bold">
                  <UIcon name="i-lucide-triangle-alert" class="size-3.5" /> No vinculado
                </span>
              </td>
              <td class="px-6 py-4">
                <span class="inline-flex rounded-full px-2.5 py-0.5 text-xs font-bold" :class="stockBadge(item.variants[variant]).cls">
                  {{ stockBadge(item.variants[variant]).label }}
                </span>
              </td>
              <td class="px-6 py-4 text-right font-medium text-slate-600">
                {{ item.variants[variant]?.linked_product ? formatMoney(item.variants[variant].linked_product!.sale_price) : '-' }}
              </td>
              <td class="px-6 py-4 text-right font-bold text-slate-800">
                {{ item.variants[variant]?.linked_product ? formatMoney(item.variants[variant].subtotal) : '-' }}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  </div>
</template>
