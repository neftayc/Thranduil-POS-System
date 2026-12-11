<script setup lang="ts">
import { formatUnits } from '~/composables/stockAi/common'
import { generatedAtLabel, useSupplierQuotesContext } from '~/composables/useSupplierQuotes'

// Quote search and list; the open quote shows its edited total (F9-T9).
const { quoteSearch, error, message, filteredQuotes, loadingQuotes, selectedQuoteId, editedTotalCost, selectQuote } =
  useSupplierQuotesContext()
</script>

<template>
  <section class="ui-card space-y-4">
    <input
      v-model="quoteSearch"
      type="text"
      class="ui-input"
      placeholder="Buscar cotización por proveedor o fecha..."
    />

    <div v-if="error" class="ui-alert-error">{{ error }}</div>
    <div v-else-if="message" class="ui-alert">{{ message }}</div>

    <div v-if="!filteredQuotes.length && !loadingQuotes" class="ui-empty-state mt-4">
      No hay cotizaciones que coincidan con la búsqueda.
    </div>

    <div v-else class="ui-table-wrap mt-4 max-h-[40vh] overflow-auto">
      <table class="ui-table">
        <thead>
          <tr>
            <th>Proveedor</th>
            <th>Fecha</th>
            <th>Items</th>
            <th>Total</th>
            <th>Acción</th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="quote in filteredQuotes"
            :key="quote.id"
            :class="selectedQuoteId === quote.id ? 'bg-indigo-50/60' : ''"
          >
            <td class="font-semibold text-slate-800">{{ quote.supplier_name }}</td>
            <td class="text-slate-600">{{ generatedAtLabel(quote.created_at) }}</td>
            <td class="font-semibold text-slate-700">{{ formatUnits(quote.total_items) }}</td>
            <td class="font-semibold text-slate-800">
              {{
                selectedQuoteId === quote.id
                  ? formatMoney(editedTotalCost)
                  : formatMoney(quote.total_cost)
              }}
            </td>
            <td>
              <button class="ui-btn-secondary px-3 py-2 text-xs" @click="selectQuote(quote.id)">
                {{ selectedQuoteId === quote.id ? 'Abierta' : 'Ver' }}
              </button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </section>
</template>
