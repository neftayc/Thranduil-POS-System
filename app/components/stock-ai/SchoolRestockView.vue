<script setup lang="ts">
import { useSchoolRestockContext } from '~/composables/stockAi/useSchoolRestock'

// «Alerta inmediata» tab: school purchase report and the quote saved from it (F9-T9). The state lives in the page,
// so the selection survives switching tabs.
const {
  scenario,
  loading,
  savingQuote,
  error,
  message,
  report,
  suppliers,
  selectedSupplierId,
  quoteNotes,
  selectedQuoteItems,
  selectedQuoteUnits,
  categoryCards,
  totalSelectedInvestment,
  generatedAtLabel,
  openCategoryModal,
  loadReport,
  saveSupplierQuote
} = useSchoolRestockContext()
</script>

<template>
  <div class="space-y-6">
    <section class="ui-card">
      <div class="grid gap-3 md:max-w-sm">
        <label class="text-sm font-semibold text-slate-600">
          Mínimo requerido por producto (u.)
          <input
            v-model.number="scenario.min_required_units"
            type="number"
            min="1"
            max="5000"
            class="ui-input mt-1"
          />
        </label>
      </div>

      <div class="mt-4 flex flex-wrap items-center justify-between gap-3">
        <button class="ui-btn min-w-[190px]" :disabled="loading" @click="loadReport">
          {{ loading ? 'Calculando...' : 'Actualizar informe' }}
        </button>
      </div>

      <p class="mt-3 text-xs font-medium text-slate-500">
        Escenario actual:
        comprar cuando stock actual sea menor a {{ scenario.min_required_units }} unidades.
      </p>
    </section>

    <div v-if="error" class="ui-alert-error">{{ error }}</div>
    <div v-else-if="message" class="ui-alert">{{ message }}</div>

    <section v-if="report" class="grid gap-4 md:grid-cols-2 xl:grid-cols-5">
      <article class="ui-card">
        <p class="text-xs font-semibold uppercase tracking-wide text-slate-400">Productos sugeridos</p>
        <p class="mt-2 text-3xl font-extrabold text-slate-800">{{ formatNumber(report.summary.suggested_products) }}</p>
        <p class="mt-1 text-xs text-slate-400">Stock menor al mínimo global</p>
      </article>

      <article class="ui-card">
        <p class="text-xs font-semibold uppercase tracking-wide text-slate-400">Críticos hoy</p>
        <p class="mt-2 text-3xl font-extrabold text-rose-600">{{ formatNumber(report.summary.critical_count) }}</p>
        <p class="mt-1 text-xs text-slate-400">Stockouts: {{ formatNumber(report.summary.stockouts_now) }}</p>
      </article>

      <article class="ui-card">
        <p class="text-xs font-semibold uppercase tracking-wide text-slate-400">Unidades por comprar</p>
        <p class="mt-2 text-3xl font-extrabold text-indigo-600">{{ formatNumber(report.summary.total_buy_units) }}</p>
        <p class="mt-1 text-xs text-slate-400">Para llegar al mínimo configurado</p>
      </article>

      <article class="ui-card">
        <p class="text-xs font-semibold uppercase tracking-wide text-slate-400">Inversión estimada</p>
        <p class="mt-2 text-2xl font-extrabold text-slate-800">{{ formatMoney(report.summary.estimated_investment) }}</p>
        <p class="mt-1 text-xs text-slate-400">Margen esperado: {{ formatMoney(report.summary.expected_margin) }}</p>
      </article>

      <article class="ui-card">
        <p class="text-xs font-semibold uppercase tracking-wide text-slate-400">Mínimo global</p>
        <p class="mt-2 text-3xl font-extrabold text-emerald-600">{{ formatNumber(report.scenario.min_required_units) }} u.</p>
        <p class="mt-1 text-xs text-slate-400">Actualizado: {{ generatedAtLabel || '-' }}</p>
      </article>
    </section>

    <section v-if="report" class="ui-card">
      <div class="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h3 class="text-lg font-extrabold text-slate-800">Listado por categorías</h3>
          <p class="text-sm text-slate-500">
            Haz clic en una categoría para elegir productos, cantidad y unidad en el modal.
          </p>
        </div>
        <div class="rounded-xl border border-indigo-100 bg-indigo-50 px-4 py-3">
          <p class="text-xs font-semibold uppercase tracking-wide text-indigo-600">Inversión total seleccionada</p>
          <p class="mt-1 text-xl font-extrabold text-indigo-700">{{ formatMoney(totalSelectedInvestment) }}</p>
        </div>
      </div>

      <div class="mt-4 grid gap-3 xl:grid-cols-[minmax(220px,1fr)_minmax(260px,1.5fr)_auto]">
        <label class="text-sm font-semibold text-slate-600">
          Proveedor cotización
          <select v-model="selectedSupplierId" class="ui-select mt-1 w-full">
            <option value="">Seleccionar proveedor</option>
            <option v-for="supplier in suppliers" :key="`supplier-${supplier.id}`" :value="supplier.id">
              {{ supplier.name }}
            </option>
          </select>
        </label>

        <label class="text-sm font-semibold text-slate-600">
          Nota cotización (opcional)
          <input
            v-model="quoteNotes"
            type="text"
            class="ui-input mt-1"
            placeholder="Ejemplo: campaña escolar marzo"
          />
        </label>

        <button
          class="ui-btn h-11 min-w-[220px] self-end"
          :disabled="savingQuote || !selectedSupplierId || !selectedQuoteItems.length"
          @click="saveSupplierQuote"
        >
          {{
            savingQuote
              ? 'Guardando cotización...'
              : `Guardar cotización (${formatNumber(selectedQuoteItems.length)} productos)`
          }}
        </button>
      </div>

      <p class="mt-2 text-xs font-medium text-slate-500">
        Seleccionados para cotizar:
        {{ formatNumber(selectedQuoteItems.length) }} productos ·
        {{ formatNumber(selectedQuoteUnits) }} unidades.
      </p>

      <div v-if="!categoryCards.length" class="ui-empty-state mt-5">
        No hay productos sugeridos para este escenario.
      </div>

      <div v-else class="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <button
          v-for="card in categoryCards"
          :key="`category-${card.key}`"
          type="button"
          class="rounded-2xl border border-slate-200 bg-white p-5 text-left shadow-xs transition hover:-translate-y-0.5 hover:border-indigo-300 hover:shadow-md"
          @click="openCategoryModal(card.key)"
        >
          <p class="text-xs font-extrabold uppercase tracking-[0.16em] text-indigo-500">{{ card.label }}</p>
          <p class="mt-3 text-sm font-medium text-slate-500">
            {{ formatNumber(card.products_count) }} productos
          </p>
          <p class="text-sm font-medium text-slate-500">
            {{ formatNumber(card.selected_count) }} seleccionados · {{ formatNumber(card.selected_units) }} unidades
          </p>

          <div class="mt-4 rounded-xl border border-slate-100 bg-slate-50 px-3 py-2">
            <p class="text-xs text-slate-500">Costo total de inversión</p>
            <p class="mt-1 text-lg font-extrabold text-slate-800">{{ formatMoney(card.selected_investment) }}</p>
            <p class="mt-0.5 text-xs text-slate-400">
              Base sugerida: {{ formatMoney(card.suggested_investment) }}
            </p>
          </div>
        </button>
      </div>
    </section>

    <StockAiSchoolRestockCategoryDialog />
  </div>
</template>
