<script setup lang="ts">
import { formatUnits } from '~/composables/stockAi/common'
import { generatedAtLabel, useSupplierQuotesContext } from '~/composables/useSupplierQuotes'

// Open quote: header, actions (JSON, print, save) and its editable lines (F9-T9).
const {
  loadingDetail,
  quoteDetail,
  quoteItems,
  editedTotalCost,
  editedTotalProducts,
  saving,
  hasChanges,
  openJsonModal,
  printProductsList,
  saveChanges
} = useSupplierQuotesContext()
</script>

<template>
  <section class="ui-card">
    <div v-if="loadingDetail" class="ui-empty-state">Cargando detalle...</div>

    <div v-else-if="!quoteDetail" class="ui-empty-state">
      Selecciona una cotización para ver el detalle.
    </div>

    <template v-else>
      <div class="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 class="text-xl font-extrabold text-slate-800">{{ quoteDetail.supplier_name }}</h3>
          <p class="mt-1 text-sm text-slate-500">
            Fecha: {{ generatedAtLabel(quoteDetail.created_at) }} · Mínimo base: {{ formatUnits(quoteDetail.min_required_units) }} u.
          </p>
          <p v-if="quoteDetail.notes" class="mt-1 text-sm text-slate-500">
            Nota: {{ quoteDetail.notes }}
          </p>
        </div>

        <div class="rounded-xl border border-indigo-100 bg-indigo-50 px-4 py-3 text-right">
          <p class="text-xs font-semibold uppercase tracking-wide text-indigo-600">Total editable</p>
          <p class="mt-1 text-xl font-extrabold text-indigo-700">{{ formatMoney(editedTotalCost) }}</p>
          <p class="mt-1 text-xs text-indigo-600">{{ formatUnits(editedTotalProducts) }} productos</p>
        </div>
      </div>

      <div class="mt-4 flex flex-wrap items-center justify-end gap-2">
        <button class="ui-btn-secondary px-4 py-2 text-xs" @click="openJsonModal">
          JSON
        </button>
        <button class="ui-btn-secondary px-4 py-2 text-xs" @click="printProductsList">
          Imprimir listado
        </button>
        <button class="ui-btn-secondary px-4 py-2 text-xs" :disabled="saving || !hasChanges" @click="saveChanges">
          {{ saving ? 'Guardando cambios...' : 'Guardar cambios' }}
        </button>
      </div>

      <div class="ui-table-wrap mt-4 max-h-[60vh] overflow-auto">
        <table class="ui-table">
          <thead>
            <tr>
              <th>Producto</th>
              <th>Marca</th>
              <th>Stock actual</th>
              <th>Cantidad</th>
              <th>Unidad</th>
              <th>Costo unitario</th>
              <th>Inversión</th>
            </tr>
          </thead>
          <tbody>
            <StockAiQuoteLineRow v-for="(item, index) in quoteItems" :key="item.id" :index="index" />
          </tbody>
        </table>
      </div>
    </template>
  </section>
</template>
