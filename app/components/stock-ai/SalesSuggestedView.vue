<script setup lang="ts">
import { formatUnits, quoteCode } from '~/composables/stockAi/common'
import { useSalesSuggestions } from '~/composables/stockAi/useSalesSuggestions'

// «Sugeridos por ventas» tab (core purchases); the logic lives in useSalesSuggestions (F9-T9).
const {
  loading,
  savingQuote,
  error,
  message,
  report,
  statusFilter,
  suppliers,
  selectedSupplierId,
  quoteNotes,
  saveModalOpen,
  activeQuote,
  generatedAtLabel,
  periodLabel,
  filteredSuggestions,
  statusFilterLabel,
  filteredSummary,
  ensureSelection,
  selectedQuoteItems,
  selectedQuoteUnits,
  selectedQuoteCost,
  isInActiveQuote,
  openSaveModal,
  closeSaveModal,
  saveSupplierQuote,
  loadReport,
  load
} = useSalesSuggestions()

onMounted(load)
</script>


<template>
  <div class="space-y-6 pb-20 xl:pb-8">
    <section class="ui-card">
      <div class="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 class="ui-heading">Sugeridos de compra por ventas</h2>
          <p class="ui-subtitle">
            Fecha de corte fija: 2026-03-09. Base: ventas acumuladas desde 2025-01-01 hasta esa fecha.
          </p>
        </div>

        <button class="ui-btn min-w-[180px]" :disabled="loading" @click="loadReport">
          {{ loading ? 'Calculando...' : 'Actualizar sugeridos' }}
        </button>
      </div>

      <div v-if="error" class="ui-alert-error mt-4">{{ error }}</div>
      <div v-else-if="message" class="ui-alert mt-4">{{ message }}</div>
    </section>

    <section v-if="report" class="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
      <article class="ui-card">
        <p class="text-xs font-semibold uppercase tracking-wide text-slate-400">Productos (filtro)</p>
        <p class="mt-2 text-3xl font-extrabold text-slate-800">{{ formatUnits(filteredSummary.products) }}</p>
      </article>

      <article class="ui-card">
        <p class="text-xs font-semibold uppercase tracking-wide text-slate-400">Unidades (filtro)</p>
        <p class="mt-2 text-3xl font-extrabold text-indigo-600">{{ formatUnits(filteredSummary.total_buy_units) }}</p>
      </article>

      <article class="ui-card">
        <p class="text-xs font-semibold uppercase tracking-wide text-slate-400">Inversión (filtro)</p>
        <p class="mt-2 text-2xl font-extrabold text-slate-800">{{ formatMoney(filteredSummary.estimated_investment) }}</p>
      </article>

      <article class="ui-card">
        <p class="text-xs font-semibold uppercase tracking-wide text-slate-400">Escenario</p>
        <p class="mt-2 text-sm font-bold text-slate-700">Fecha corte: {{ report.scenario.as_of_date }}</p>
        <p class="mt-1 text-xs text-slate-500">
          Filtro: {{ statusFilterLabel }}
        </p>
        <p class="mt-1 text-xs text-slate-500">
          Periodo base: {{ periodLabel }}
        </p>
        <p class="mt-1 text-xs text-slate-500">
          Ajustes salida suman en ventas: {{ report.scenario.include_adjust_out_as_sales ? 'Sí' : 'No' }}
        </p>
        <p class="mt-1 text-xs text-slate-500">
          Actualizado: {{ generatedAtLabel }}
        </p>
      </article>
    </section>

    <section v-if="report" class="ui-card">
      <div class="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div class="flex flex-wrap items-end gap-3">
          <label class="text-sm font-semibold text-slate-600">
            Filtrar por status
            <select v-model="statusFilter" class="ui-select mt-1 min-w-[220px]">
              <option value="todos">Todos</option>
              <option value="comprar">Comprar ahora</option>
              <option value="monitorear">Monitorear</option>
            </select>
          </label>

          <button
            class="ui-btn-secondary h-11 min-w-[170px]"
            :disabled="!selectedQuoteItems.length"
            @click="openSaveModal"
          >
            Save ({{ formatUnits(selectedQuoteItems.length) }})
          </button>
        </div>

        <p class="text-xs font-semibold text-slate-500">
          Mostrando {{ formatUnits(filteredSuggestions.length) }} ·
          Seleccionados {{ formatUnits(selectedQuoteItems.length) }} ·
          {{ formatMoney(selectedQuoteCost) }}
        </p>
        <p v-if="activeQuote" class="text-xs font-semibold text-emerald-600">
          Cotización activa #{{ quoteCode(activeQuote.id) }} · {{ formatUnits(activeQuote.total_items) }} items
        </p>
      </div>

      <div v-if="!filteredSuggestions.length" class="ui-empty-state">
        No hay productos sugeridos para este escenario.
      </div>

      <div v-else class="ui-table-wrap max-h-[72vh] overflow-auto">
        <table class="ui-table">
          <thead>
            <tr>
              <th>Action</th>
              <th>Estado</th>
              <th>Producto</th>
              <th>Stock actual</th>
              <th>Compras periodo</th>
              <th>Ventas caja periodo</th>
              <th>Ajustes salida periodo</th>
              <th>Ventas periodo</th>
              <th>Saldo compras-ventas</th>
              <th>Objetivo (ventas periodo)</th>
              <th>Cantidad sugerida</th>
              <th>Inversión</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="item in filteredSuggestions" :key="item.product_id">
              <td>
                <div class="flex items-center gap-2">
                  <input
                    v-model="ensureSelection(item).selected"
                    type="checkbox"
                    class="h-4 w-4 rounded-sm border-slate-300"
                  />
                </div>
                <p v-if="isInActiveQuote(item.product_id)" class="mt-1 text-[11px] font-semibold text-emerald-600">
                  Ya en cotización activa
                </p>
              </td>
              <td>
                <span
                  :class="
                    item.is_suggested
                      ? 'inline-flex rounded-full bg-rose-100 px-2 py-1 text-xs font-bold text-rose-700'
                      : 'inline-flex rounded-full bg-slate-100 px-2 py-1 text-xs font-bold text-slate-600'
                  "
                >
                  {{ item.is_suggested ? 'Comprar ahora' : 'Monitorear' }}
                </span>
              </td>
              <td>
                <p class="font-semibold text-slate-800">{{ item.name }}</p>
                <p class="mt-1 text-xs text-slate-400">{{ item.brand || 'Sin marca' }}</p>
              </td>
              <td class="font-semibold text-slate-700">{{ formatUnits(item.stock_on_hand) }}</td>
              <td class="font-semibold text-slate-700">{{ formatUnits(item.purchases_period_units) }}</td>
              <td class="font-semibold text-slate-700">{{ formatUnits(item.sales_recorded_period_units) }}</td>
              <td class="font-semibold text-slate-700">{{ formatUnits(item.adjust_out_period_units) }}</td>
              <td class="font-semibold text-slate-700">{{ formatUnits(item.sales_period_units) }}</td>
              <td class="font-semibold text-slate-700">{{ formatUnits(item.remaining_from_period_purchases) }}</td>
              <td class="font-semibold text-slate-700">{{ formatUnits(item.reference_demand_units) }}</td>
              <td class="font-semibold text-indigo-700">{{ formatUnits(item.suggested_purchase_qty) }}</td>
              <td class="font-semibold text-slate-800">{{ formatMoney(item.estimated_purchase_cost) }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <transition
      enter-active-class="transition duration-200"
      enter-from-class="opacity-0"
      enter-to-class="opacity-100"
      leave-active-class="transition duration-150"
      leave-from-class="opacity-100"
      leave-to-class="opacity-0"
    >
      <div v-if="saveModalOpen" class="fixed inset-0 z-90">
        <button class="absolute inset-0 bg-slate-900/55" aria-label="Cerrar modal" @click="closeSaveModal" />

        <div class="absolute inset-0 overflow-y-auto p-4 sm:p-6" @click.stop>
          <article
            class="mx-auto my-2 w-full max-w-xl rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl sm:my-6 sm:p-6"
          >
            <header class="flex items-start justify-between gap-3">
              <div>
                <h3 class="text-lg font-extrabold text-slate-800">Guardar cotización</h3>
                <p class="mt-1 text-sm text-slate-500">
                  {{ formatUnits(selectedQuoteItems.length) }} productos ·
                  {{ formatUnits(selectedQuoteUnits) }} unidades ·
                  {{ formatMoney(selectedQuoteCost) }}
                </p>
              </div>
              <button class="ui-btn-secondary px-3 py-2 text-sm" @click="closeSaveModal">Cerrar</button>
            </header>

            <div class="mt-4 space-y-3">
              <label class="text-sm font-semibold text-slate-600">
                Proveedor
                <select v-model="selectedSupplierId" class="ui-select mt-1 w-full">
                  <option value="">Seleccionar proveedor</option>
                  <option v-for="supplier in suppliers" :key="`supplier-modal-${supplier.id}`" :value="supplier.id">
                    {{ supplier.name }}
                  </option>
                </select>
              </label>

              <label class="text-sm font-semibold text-slate-600">
                Nota (opcional)
                <input
                  v-model="quoteNotes"
                  type="text"
                  class="ui-input mt-1"
                  placeholder="Ejemplo: sugeridos corte 2026-03-09"
                />
              </label>
            </div>

            <div class="mt-5 flex justify-end gap-2">
              <button class="ui-btn-secondary" @click="closeSaveModal">Cancelar</button>
              <button
                class="ui-btn min-w-[180px]"
                :disabled="savingQuote || !selectedSupplierId || !selectedQuoteItems.length"
                @click="saveSupplierQuote"
              >
                {{ savingQuote ? 'Guardando...' : 'Guardar cotización' }}
              </button>
            </div>
          </article>
        </div>
      </div>
    </transition>
  </div>
</template>
