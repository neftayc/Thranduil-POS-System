<script setup lang="ts">
import { formatUnits, productLabel, type ComboComponent, type ComboLine, type ComboLineMetrics, type ComboPlan } from "~/composables/combos/model"

// One product line of a component: quantity, product search and its stock/cost (F9-T6).
const props = defineProps<{ combo: ComboPlan; component: ComboComponent; row: ComboLineMetrics }>()
const {
  activeSearchLineId,
  getLineSuggestions,
  openLineSearch,
  onLineSearchInput,
  closeLineSearchLater,
  selectLineProduct,
  clearLineProduct,
  removeLine,
  sanitizeCombo,
} = useKitWorkspaceContext()

// The line is workspace state (useKitWorkspace), edited in place as in the original page.
const line = computed<ComboLine>(() => props.row.line)
</script>

<template>
  <div class="rounded-lg border border-gray-200 bg-slate-50 p-2">
    <div class="grid grid-cols-12 gap-2">
      <div class="col-span-2">
        <label class="mb-1 block text-[10px] font-bold uppercase tracking-wide text-slate-400">Cant.</label>
        <input
          v-model.number="line.qtyPerCombo"
          type="number"
          min="1"
          class="w-full rounded-lg border border-gray-200 px-2 py-2 text-sm font-semibold text-slate-700"
          @change="sanitizeCombo(combo)"
        />
      </div>

      <div class="col-span-8">
        <label class="mb-1 block text-[10px] font-bold uppercase tracking-wide text-slate-400">Producto</label>
        <div class="relative">
          <input
            v-model="line.search"
            type="text"
            class="ui-input"
            placeholder="Selecciona producto"
            @focus="openLineSearch(line.id)"
            @input="onLineSearchInput(line)"
            @blur="closeLineSearchLater(line.id)"
          />

          <div
            v-if="activeSearchLineId === line.id"
            class="absolute left-0 right-0 z-30 mt-1 max-h-56 overflow-y-auto rounded-xl border border-gray-200 bg-white p-1 shadow-xl"
          >
            <button
              v-for="product in getLineSuggestions(component, line)"
              :key="`${line.id}-${product.id}`"
              class="flex w-full items-center justify-between gap-2 rounded-lg px-2 py-2 text-left text-sm font-medium text-slate-700 transition hover:bg-slate-100"
              @mousedown.prevent="selectLineProduct(line, product)"
            >
              <span class="truncate">{{ productLabel(product) }}</span>
              <span class="shrink-0 text-[11px] font-bold text-slate-500">
                Stock {{ formatUnits(product.stock_on_hand) }}
              </span>
            </button>

            <p
              v-if="!getLineSuggestions(component, line).length"
              class="px-2 py-2 text-xs font-semibold text-slate-400"
            >
              Sin coincidencias.
            </p>
          </div>
        </div>
      </div>

      <div class="col-span-2 flex items-end justify-end gap-1">
        <button
          class="rounded-lg border border-gray-200 bg-white px-2 py-2 text-[11px] font-bold text-slate-500 transition hover:bg-slate-100"
          @click="clearLineProduct(line)"
        >
          Limpiar
        </button>
        <button
          class="rounded-lg border border-rose-200 bg-rose-50 px-2 py-2 text-[11px] font-bold text-rose-700 transition hover:bg-rose-100"
          @click="removeLine(component, line.id)"
        >
          Quitar
        </button>
      </div>
    </div>

    <div class="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] font-semibold text-slate-500">
      <span>Stock: {{ row.product ? formatUnits(row.availableUnits) : "-" }}</span>
      <span>Costo: {{ row.product ? formatMoney(row.lineCostTotal) : "-" }}</span>
      <span>Venta ref: {{ row.product ? formatMoney(row.lineSaleTotal) : "-" }}</span>
    </div>
  </div>
</template>
