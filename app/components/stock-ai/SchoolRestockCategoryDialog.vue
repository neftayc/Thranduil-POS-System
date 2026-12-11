<script setup lang="ts">
import { unitOptions, useSchoolRestockContext } from '~/composables/stockAi/useSchoolRestock'

// Products of one category: selection, quantity and unit for the school purchase quote (F9-T9).
const {
  categoryModalOpen,
  activeCategory,
  modalSearch,
  modalRows,
  ensureSelection,
  sanitizeQty,
  lineInvestment,
  closeCategoryModal
} = useSchoolRestockContext()
</script>

<template>
  <transition
    enter-active-class="transition duration-200"
    enter-from-class="opacity-0"
    enter-to-class="opacity-100"
    leave-active-class="transition duration-150"
    leave-from-class="opacity-100"
    leave-to-class="opacity-0"
  >
    <div v-if="categoryModalOpen" class="fixed inset-0 z-80">
      <button
        class="absolute inset-0 bg-slate-900/55"
        aria-label="Cerrar modal"
        @click="closeCategoryModal"
      />

      <div class="absolute inset-0 overflow-y-auto p-4 sm:p-6" @click.stop>
        <article
          v-if="activeCategory"
          class="mx-auto my-2 flex max-h-[calc(100dvh-1rem)] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl sm:my-4 sm:max-h-[calc(100dvh-3rem)]"
        >
          <header class="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 px-5 py-4 sm:px-6">
            <div>
              <p class="text-xs font-extrabold uppercase tracking-[0.16em] text-indigo-500">Categoría</p>
              <h3 class="mt-1 text-xl font-extrabold text-slate-800">{{ activeCategory.label }}</h3>
              <p class="mt-1 text-sm text-slate-500">
                Selecciona productos y define cantidad/unidad para calcular inversión.
              </p>
            </div>
            <button class="ui-btn-secondary" @click="closeCategoryModal">Cerrar</button>
          </header>

          <div class="min-h-0 space-y-4 overflow-y-auto p-5 sm:p-6">
            <div class="grid gap-3 sm:grid-cols-3">
              <div class="rounded-xl border border-slate-100 bg-slate-50 px-3 py-2">
                <p class="text-xs text-slate-500">Productos categoría</p>
                <p class="mt-1 text-lg font-bold text-slate-800">{{ formatNumber(activeCategory.products_count) }}</p>
              </div>
              <div class="rounded-xl border border-slate-100 bg-slate-50 px-3 py-2">
                <p class="text-xs text-slate-500">Seleccionados</p>
                <p class="mt-1 text-lg font-bold text-slate-800">{{ formatNumber(activeCategory.selected_count) }}</p>
              </div>
              <div class="rounded-xl border border-indigo-100 bg-indigo-50 px-3 py-2">
                <p class="text-xs text-indigo-600">Costo total de inversión</p>
                <p class="mt-1 text-lg font-bold text-indigo-700">{{ formatMoney(activeCategory.selected_investment) }}</p>
              </div>
            </div>

            <input
              v-model="modalSearch"
              type="text"
              class="ui-input"
              placeholder="Buscar por nombre, código o marca..."
            />

            <div class="ui-table-wrap max-h-[56vh] overflow-auto">
              <table class="ui-table">
                <thead>
                  <tr>
                    <th>Check selected</th>
                    <th>Name</th>
                    <th>codigo</th>
                    <th>costo_compra</th>
                    <th>Cantidad</th>
                    <th>Unidad</th>
                    <th>Inversión</th>
                  </tr>
                </thead>
                <tbody>
                  <tr
                    v-for="item in modalRows"
                    :key="`modal-${item.product_id}`"
                    :class="ensureSelection(item).selected ? 'bg-indigo-50/50' : ''"
                  >
                    <td>
                      <input
                        v-model="ensureSelection(item).selected"
                        type="checkbox"
                        class="h-4 w-4 rounded-sm border-slate-300"
                      />
                    </td>
                    <td>
                      <p class="font-semibold text-slate-800">{{ item.name }}</p>
                      <p class="mt-1 text-xs text-slate-400">{{ item.brand || 'Sin marca' }}</p>
                    </td>
                    <td class="font-semibold text-slate-700">{{ item.sku || '-' }}</td>
                    <td class="font-semibold text-slate-700">{{ formatMoney(item.estimated_unit_cost) }}</td>
                    <td>
                      <input
                        v-model.number="ensureSelection(item).qty"
                        type="number"
                        min="1"
                        step="1"
                        class="ui-input max-w-[120px]"
                        :disabled="!ensureSelection(item).selected"
                        @input="sanitizeQty(item)"
                        @change="sanitizeQty(item)"
                      />
                    </td>
                    <td>
                      <select
                        v-model="ensureSelection(item).unit"
                        class="ui-select min-w-[130px]"
                        :disabled="!ensureSelection(item).selected"
                      >
                        <option v-for="option in unitOptions(item)" :key="`${item.product_id}-${option}`" :value="option">
                          {{ option }}
                        </option>
                      </select>
                    </td>
                    <td class="font-semibold text-slate-800">{{ formatMoney(lineInvestment(item)) }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </article>
      </div>
    </div>
  </transition>
</template>
