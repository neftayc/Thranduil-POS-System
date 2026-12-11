<script setup lang="ts">
import {
  formatQty,
  statusClass,
  statusLabel,
  type ProductProfitabilityItem,
} from '~/composables/reports/productProfitability'

const props = defineProps<{
  rows: ProductProfitabilityItem[]
  loading: boolean
  adjustmentsCountedAsSales: boolean
  total: number
  offset: number
  pageSize: number
}>()
const emit = defineEmits<{ page: [offset: number] }>()

const right = { class: { th: 'text-right', td: 'text-right' } }
const columns = computed(() => [
  { id: 'product', header: 'Producto' },
  { id: 'purchases', header: 'Compras', meta: right },
  { id: 'sales', header: 'Ventas registradas', meta: right },
  {
    id: 'adjustment',
    header: props.adjustmentsCountedAsSales ? 'Ajuste inv. (cant/costo)' : 'Ajuste inv. (informativo)',
    meta: right,
  },
  { id: 'balance', header: 'Balance', meta: right },
  { id: 'recovered', header: '% recuperado', meta: right },
  { id: 'status', header: 'Estado' },
  { id: 'inventory', header: 'Stock valorizado', meta: right },
  { id: 'pending', header: 'Capital pendiente', meta: right },
])

// The server paginates (F7-T7): the page number maps to the offset of the next request.
const page = computed({
  get: () => Math.floor(props.offset / props.pageSize) + 1,
  set: (next: number) => emit('page', (next - 1) * props.pageSize),
})
const shortDate = (value: string | null) => (value ? formatDate(value, { fields: DATE_FIELDS.numericDate }) : '-')
</script>

<template>
  <section class="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
    <UTable
      :data="loading ? [] : rows"
      :columns="columns"
      :get-row-id="(item: ProductProfitabilityItem) => item.product_id"
      :watch-options="{ deep: false }"
      :ui="{ base: 'min-w-full text-sm', th: 'font-bold text-slate-600', tr: 'transition hover:bg-slate-50', td: 'align-top whitespace-normal' }"
    >
      <template #product-cell="{ row: { original: item } }">
        <p class="font-semibold text-slate-800">{{ item.name }}</p>
        <p class="text-xs text-slate-500">SKU: {{ item.sku || 'Sin SKU' }} · {{ item.brand || 'Sin marca' }}</p>
        <p class="mt-1 text-xs font-medium text-slate-500">Categoria: {{ item.category_name || 'Sin categoria' }}</p>
        <p class="mt-1 text-xs text-slate-400">
          Ult. compra: {{ shortDate(item.last_purchase_at) }} · Ult. venta: {{ shortDate(item.last_sale_at) }}
        </p>
        <p v-if="item.last_adjustment_at" class="mt-1 text-xs font-medium text-indigo-600">
          Ult. ajuste considerado: {{ shortDate(item.last_adjustment_at) }}
        </p>
      </template>
      <template #purchases-cell="{ row: { original: item } }">
        <p class="font-semibold text-slate-700">{{ formatMoney(item.purchase_total) }}</p>
        <p class="text-xs text-slate-500">{{ formatQty(item.purchase_qty) }} {{ item.unit }}</p>
      </template>
      <template #sales-cell="{ row: { original: item } }">
        <p class="font-semibold text-slate-700">{{ formatMoney(item.sales_recorded_total) }}</p>
        <p class="text-xs text-slate-500">{{ formatQty(item.sales_recorded_qty) }} {{ item.unit }}</p>
        <p class="text-xs text-slate-400">Solo ventas de caja</p>
      </template>
      <template #adjustment-cell="{ row: { original: item } }">
        <p class="font-semibold text-slate-700">{{ formatQty(item.sales_from_adjustment_qty) }} {{ item.unit }}</p>
        <p v-if="adjustmentsCountedAsSales" class="text-xs font-medium text-indigo-600">
          Venta est.: {{ formatMoney(item.sales_from_adjustment_total) }}
        </p>
        <p v-else class="text-xs text-slate-400">No suma a ventas</p>
        <p class="text-xs text-slate-500">
          Costo: {{ formatMoney(Number(item.sales_from_adjustment_qty || 0) * Number(item.avg_cost || 0)) }}
        </p>
      </template>
      <template #balance-cell="{ row: { original: item } }">
        <p class="font-semibold" :class="item.balance >= 0 ? 'text-emerald-600' : 'text-rose-600'">
          {{ formatMoney(item.balance) }}
        </p>
        <p class="text-xs text-slate-500">Ventas usadas: {{ formatMoney(item.sales_total) }}</p>
        <p class="text-xs text-slate-500">
          Margen: {{ item.margin_pct === null ? '-' : formatPercent(item.margin_pct) }}
        </p>
      </template>
      <template #recovered-cell="{ row: { original: item } }">
        <p class="font-semibold text-slate-700">{{ formatPercent(item.capital_recovered_pct) }}</p>
        <div class="mt-2 h-1.5 w-full rounded-full bg-slate-100">
          <div
            class="h-1.5 rounded-full bg-indigo-500"
            :style="{ width: `${Math.max(0, Math.min(100, item.capital_recovered_pct))}%` }"
          />
        </div>
      </template>
      <template #status-cell="{ row: { original: item } }">
        <span class="inline-flex rounded-full border px-2.5 py-1 text-xs font-semibold" :class="statusClass(item.status)">
          {{ statusLabel(item.status) }}
        </span>
        <p v-if="item.capital_covered_with_stock" class="mt-1 text-xs font-semibold text-indigo-600">
          Capital cubierto con stock actual
        </p>
      </template>
      <template #inventory-cell="{ row: { original: item } }">
        <p class="font-semibold text-slate-700">{{ formatMoney(item.inventory_value) }}</p>
        <p class="text-xs text-slate-500">
          {{ formatQty(item.stock_on_hand) }} {{ item.unit }} · Costo: {{ formatMoney(item.avg_cost) }}
        </p>
      </template>
      <template #pending-cell="{ row: { original: item } }">
        <p class="font-semibold text-slate-700">{{ formatMoney(item.capital_pending) }}</p>
        <p class="text-xs text-slate-500">Pendiente neto: {{ formatMoney(item.capital_pending_after_stock) }}</p>
      </template>
      <template #empty>
        <span class="text-sm font-medium text-slate-400">
          {{ loading ? 'Cargando reporte...' : 'No hay resultados para los filtros actuales.' }}
        </span>
      </template>
    </UTable>

    <div class="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 px-4 py-3 text-sm text-slate-500">
      <span>
        {{ formatQty(total ? offset + 1 : 0) }}–{{ formatQty(Math.min(offset + pageSize, total)) }}
        de {{ formatQty(total) }} productos
      </span>
      <UPagination
        v-if="total > pageSize"
        v-model:page="page"
        :total="total"
        :items-per-page="pageSize"
        :disabled="loading"
      />
    </div>
  </section>
</template>
