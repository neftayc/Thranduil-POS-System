<script setup lang="ts">
import { provideSupplierQuotes } from '~/composables/useSupplierQuotes'

// «Cotizaciones» tab (core purchases): list, editable detail and its dialogs; state in useSupplierQuotes (F9-T9).
const { loadQuotes } = provideSupplierQuotes()

onMounted(loadQuotes)
</script>

<template>
  <div class="space-y-6 pb-20 xl:pb-8">
    <StockAiSupplierQuoteList />
    <StockAiSupplierQuoteEditor />
    <StockAiQuoteJsonDialog />
    <StockAiQuoteBrandCheckDialog />
    <StockAiQuoteUnitConfirmDialog />
  </div>
</template>
