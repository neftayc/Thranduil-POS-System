<script setup lang="ts">
import { formatHistoryCost, formatHistoryQty } from "~/composables/purchases/units";

const {
  canManage,
  showDetails,
  selectedPurchase,
  editingDetails,
  savingDetails,
  detailSearch,
  detailFilteredRows,
  detailVisibleCount,
  detailTotalCount,
  detailRowAmount,
  detailFilteredSubtotal,
  detailModalTotal,
  formatHistoryUnit,
  startEditingDetails,
  cancelEditingDetails,
  detailLineUnitOptions,
  saveDetailsChanges,
  closeDetails,
} = usePurchasesContext();
</script>

<template>
  <Teleport to="body">
    <div
      v-if="showDetails"
      class="fixed inset-0 z-1000 flex items-center justify-center p-4"
    >
      <!-- Backdrop -->
      <div
        class="absolute inset-0 bg-slate-900/55 backdrop-blur-xs"
        @click="closeDetails"
      ></div>

      <!-- Modal Content -->
      <div
        class="relative w-full max-w-5xl rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden flex flex-col max-h-[92vh] animate-in fade-in zoom-in-95 duration-200"
      >
      <!-- Header -->
      <div
        class="flex items-center justify-between border-b border-slate-200 px-6 py-4 bg-slate-50"
      >
        <div>
          <h3 class="font-display text-lg text-slate-800">
            Detalles de Compra
          </h3>
          <p class="text-sm text-slate-400 flex gap-2">
            <span>{{
              formatDate(selectedPurchase?.created_at, { fields: DATE_FIELDS.numericDate })
            }}</span>
            <span>·</span>
            <span class="text-indigo-600 font-medium">{{
              selectedPurchase?.invoice_no || "Sin Factura"
            }}</span>
          </p>
        </div>
        <button
          class="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-800 transition-colors"
          @click="closeDetails"
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
          >
            <path d="M18 6 6 18" />
            <path d="m6 6 12 12" />
          </svg>
        </button>
      </div>

      <div class="border-b border-slate-200 bg-white px-6 py-3">
        <div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div class="relative w-full sm:max-w-md">
            <svg
              xmlns="http://www.w3.org/2000/svg"
              width="15"
              height="15"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
              class="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
            >
              <circle cx="11" cy="11" r="8" />
              <path d="m21 21-4.3-4.3" />
            </svg>
            <input
              v-model="detailSearch"
              type="text"
              class="ui-input w-full pl-9 pr-3"
              placeholder="Buscar producto o unidad..."
            />
          </div>
        <div class="flex flex-wrap items-center gap-2 text-xs">
            <span class="ui-meta-chip">
              Mostrando {{ detailVisibleCount }} / {{ detailTotalCount }}
            </span>
            <span class="ui-meta-chip">
              Subtotal visible: {{ formatMoney(Number(detailFilteredSubtotal || 0)) }}
            </span>
          </div>
        </div>
      </div>

      <!-- Body -->
      <div class="overflow-y-auto p-0 flex-1">
        <table class="w-full text-sm text-left text-slate-600">
          <thead
            class="bg-slate-50 text-xs uppercase text-slate-500 sticky top-0 border-b border-slate-200"
          >
            <tr>
              <th class="px-6 py-3 font-semibold">Producto</th>
              <th class="px-6 py-3 font-semibold text-right">Cant.</th>
              <th class="px-6 py-3 font-semibold text-right">Costo U.</th>
              <th class="px-6 py-3 font-semibold text-right">Total</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-200">
            <tr
              v-for="item in detailFilteredRows"
              :key="item.id"
              class="hover:bg-indigo-50/30"
            >
              <td class="px-6 py-3 font-medium text-slate-700">
                {{ item.products?.name || "Producto Desconocido" }}
              </td>
              <td class="px-6 py-3 text-right font-mono">
                <div v-if="editingDetails" class="flex flex-col items-end gap-2">
                  <span>{{ formatHistoryQty(item) }}</span>
                  <select v-model="item.unit_name" class="ui-select w-36 text-right">
                    <option
                      v-for="option in detailLineUnitOptions(item)"
                      :key="`${item.id}-${option.unit_name}`"
                      :value="option.unit_name"
                    >
                      {{ option.label }}{{ option.configured ? "" : " (sin factor)" }}
                    </option>
                  </select>
                </div>
                <span v-else>
                  {{ formatHistoryQty(item) }} {{ formatHistoryUnit(item) }}
                </span>
              </td>
              <td class="px-6 py-3 text-right font-mono text-slate-400">
                {{ formatMoney(formatHistoryCost(item)) }}
              </td>
              <td class="px-6 py-3 text-right font-semibold text-emerald-600">
                {{ formatMoney(Number(detailRowAmount(item) || 0)) }}
              </td>
            </tr>
            <tr v-if="!detailFilteredRows.length">
              <td colspan="4" class="px-6 py-10 text-center text-sm text-slate-400">
                No hay productos que coincidan con la búsqueda.
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <!-- Footer -->
      <div
        class="border-t border-slate-200 bg-slate-50 px-6 py-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"
      >
        <div class="text-xs text-slate-500 font-mono">
          ID: {{ selectedPurchase?.id.slice(0, 8) }}...
        </div>
        <div class="flex flex-col items-start gap-2">
          <button
            v-if="!editingDetails && canManage"
            class="ui-btn-secondary px-3 py-2"
            :disabled="savingDetails"
            @click="startEditingDetails"
          >
            Editar detalle
          </button>
          <template v-else>
            <button
              class="ui-btn-secondary px-3 py-2"
              :disabled="savingDetails"
              @click="cancelEditingDetails"
            >
              Cancelar
            </button>
            <button
              class="ui-btn px-3 py-2"
              :disabled="savingDetails"
              @click="saveDetailsChanges"
            >
              {{ savingDetails ? "Guardando..." : "Guardar cambios" }}
            </button>
          </template>
          <p v-if="editingDetails" class="text-[11px] text-slate-500">
            Edición de registro histórico: no ajusta stock actual.
          </p>
        </div>
        <div class="text-right">
          <span class="text-sm text-slate-400 mr-3">Total Compra:</span>
          <span class="text-xl font-bold text-indigo-600"
            >{{ formatMoney(Number(detailModalTotal || 0)) }}</span
          >
        </div>
      </div>
      </div>
    </div>
  </Teleport>
</template>
