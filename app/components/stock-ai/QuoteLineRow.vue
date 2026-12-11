<script setup lang="ts">
import { formatUnits, lineTotal } from '~/composables/stockAi/common'
import { normalizeBrand } from '~/composables/stockAi/quoteBrand'
import type { QuoteItem } from '~/composables/stockAi/quoteTypes'
import { useSupplierQuotesContext } from '~/composables/useSupplierQuotes'

// One editable quote line: brand picker (change or add a brand), quantity and presentation (F9-T9).
const props = defineProps<{ index: number }>()

const {
  quoteItems,
  brandDraftValue,
  openBrandDropdown,
  onBrandInput,
  onBrandBlur,
  onBrandEnter,
  toggleBrandDropdown,
  isBrandDropdownOpen,
  selectBrandOption,
  filteredBrandOptionsForItem,
  brandCheckLoadingItemId,
  onBrandCommit,
  setItemQty,
  onUnitChange
} = useSupplierQuotesContext()
const item = computed(() => quoteItems.value[props.index] as QuoteItem)
</script>

<template>
  <tr>
    <td>
      <p class="font-semibold text-slate-800">{{ item.name }}</p>
      <p class="mt-1 text-xs text-slate-400">{{ item.category || 'Sin categoría' }}</p>
    </td>
    <td>
      <p class="text-xs font-semibold uppercase tracking-wide text-slate-400">
        Actual: {{ item.brand || 'Sin marca' }}
      </p>
      <div class="relative mt-1 min-w-[190px]">
        <input
          :value="brandDraftValue(item)"
          type="text"
          class="ui-input w-full min-w-[170px] pr-10"
          placeholder="Añadir otra marca..."
          @focus="openBrandDropdown(item.id)"
          @input="onBrandInput(item, $event); openBrandDropdown(item.id)"
          @blur="onBrandBlur(item)"
          @keydown.enter="onBrandEnter(item, $event)"
        />
        <button
          type="button"
          class="absolute inset-y-0 right-0 flex w-9 items-center justify-center text-slate-400 transition hover:text-indigo-600"
          @mousedown.prevent
          @click="toggleBrandDropdown(item.id)"
        >
          <UIcon name="i-lucide-chevron-down" class="h-4 w-4" />
        </button>

        <div
          v-if="isBrandDropdownOpen(item.id)"
          class="absolute left-0 right-0 z-20 mt-1 max-h-52 overflow-auto rounded-xl border border-slate-200 bg-white p-1 shadow-xl"
        >
          <button
            type="button"
            class="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm text-slate-700 transition hover:bg-slate-50"
            @mousedown.prevent
            @click="selectBrandOption(item, null)"
          >
            <span>Sin marca</span>
            <span class="text-xs text-slate-400">null</span>
          </button>
          <button
            v-for="brand in filteredBrandOptionsForItem(item)"
            :key="`${item.id}-brand-${brand}`"
            type="button"
            class="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm text-slate-700 transition hover:bg-indigo-50"
            @mousedown.prevent
            @click="selectBrandOption(item, brand)"
          >
            <span class="truncate">{{ brand }}</span>
            <span v-if="normalizeBrand(item.brand) === normalizeBrand(brand)" class="text-xs font-semibold text-indigo-600">
              actual
            </span>
          </button>
          <p v-if="!filteredBrandOptionsForItem(item).length" class="px-3 py-2 text-xs text-slate-400">
            No hay marcas coincidentes. Escribe la marca y haz Enter o clic en "Añadir marca".
          </p>
        </div>
      </div>
      <div class="mt-1 flex items-center gap-2">
        <button
          type="button"
          class="ui-btn-secondary px-2 py-1 text-[11px]"
          :disabled="
            brandCheckLoadingItemId === item.id ||
            normalizeBrand(brandDraftValue(item)) === normalizeBrand(item.brand)
          "
          @click="onBrandCommit(item, 'replace')"
        >
          Cambiar marca
        </button>
        <button
          type="button"
          class="ui-btn-secondary px-2 py-1 text-[11px]"
          :disabled="
            brandCheckLoadingItemId === item.id ||
            normalizeBrand(brandDraftValue(item)) === normalizeBrand(item.brand)
          "
          @click="onBrandCommit(item, 'append')"
        >
          Añadir marca
        </button>
        <p v-if="brandCheckLoadingItemId === item.id" class="text-[11px] font-semibold text-indigo-600">
          Verificando marca...
        </p>
      </div>
    </td>
    <td class="font-semibold text-slate-700">{{ formatUnits(item.stock_on_hand) }}</td>
    <td>
      <input
        v-model.number="item.qty"
        type="number"
        min="0.001"
        step="0.001"
        class="ui-input max-w-[140px]"
        @input="setItemQty(item)"
        @change="setItemQty(item)"
      />
    </td>
    <td>
      <select
        :value="item.unit_name"
        class="ui-select min-w-[160px]"
        @change="onUnitChange(item, $event)"
      >
        <option
          v-for="option in item.presentation_options"
          :key="`${item.id}-${option.unit_name}`"
          :value="option.unit_name"
        >
          {{ option.unit_name }} (x{{ formatUnits(option.factor_to_base) }})
        </option>
      </select>
    </td>
    <td class="font-semibold text-slate-700">{{ formatMoney(item.cost_unit) }}</td>
    <td class="font-semibold text-slate-800">{{ formatMoney(lineTotal(item)) }}</td>
  </tr>
</template>
