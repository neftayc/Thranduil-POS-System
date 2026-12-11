<script setup lang="ts">
import { formatUnits, toneOptions } from "~/composables/combos/model"

// Modal of the open combo: data, price, allocation per product and its components (F9-T6).
const { activeCombo, activeComboMetric, closeComboModal, sanitizeCombo, addComponent, removeComponent, addLine } =
  useKitWorkspaceContext()
</script>

<template>
  <div v-if="activeCombo && activeComboMetric" class="fixed inset-0 z-50">
    <button class="absolute inset-0 bg-slate-900/70" aria-label="Cerrar modal" @click="closeComboModal" />

    <section class="absolute inset-x-3 top-3 bottom-3 mx-auto flex max-w-7xl flex-col overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-2xl">
      <header class="flex items-center justify-between gap-3 border-b border-gray-100 px-5 py-4">
        <div class="min-w-0">
          <p class="text-xs font-black uppercase tracking-wider text-slate-500">Gestión de combo</p>
          <h2 class="truncate text-xl font-extrabold text-slate-800">{{ activeCombo.name || 'Nuevo combo' }}</h2>
        </div>
        <button class="ui-btn-secondary px-3 py-2" @click="closeComboModal">Cerrar</button>
      </header>

      <div class="flex-1 space-y-5 overflow-y-auto p-5">
        <section class="rounded-xl border border-gray-100 bg-slate-50 p-4">
          <h3 class="text-sm font-black uppercase tracking-wide text-slate-600">Datos del combo</h3>
          <div class="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
            <div>
              <label class="ui-label">Nombre</label>
              <input v-model="activeCombo.name" type="text" class="ui-input" @change="sanitizeCombo(activeCombo)" />
            </div>
            <div>
              <label class="ui-label">Color</label>
              <select v-model="activeCombo.tone" class="ui-select" @change="sanitizeCombo(activeCombo)">
                <option v-for="tone in toneOptions" :key="`modal-${tone.value}`" :value="tone.value">{{ tone.label }}</option>
              </select>
            </div>
            <div class="md:col-span-2">
              <label class="ui-label">Descripción</label>
              <input v-model="activeCombo.note" type="text" class="ui-input" />
            </div>
          </div>
        </section>

        <CombosComboPricing :metric="activeComboMetric" />

        <section class="rounded-xl border border-gray-100 bg-slate-50 p-4">
          <h3 class="text-sm font-black uppercase tracking-wide text-slate-600">
            Asignación automática por producto (según precio de venta)
          </h3>
          <p class="mt-1 text-xs font-semibold text-slate-500">
            {{
              activeCombo.pricingMode === "absolute"
                ? "Modo absoluto: el total del combo se reparte por relación de precio de venta y se calcula % de ganancia por producto."
                : "Modo base/10%: el reparto por producto se hace proporcional al costo de compra."
            }}
          </p>

          <div class="mt-3 overflow-x-auto rounded-xl border border-gray-200 bg-white">
            <table class="min-w-full text-left text-sm">
              <thead class="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-400">
                <tr>
                  <th class="px-3 py-2">Producto</th>
                  <th class="px-3 py-2">Cant.</th>
                  <th class="px-3 py-2">Costo total</th>
                  <th class="px-3 py-2">Venta ref.</th>
                  <th class="px-3 py-2">Asignado combo</th>
                  <th class="px-3 py-2">Ganancia %</th>
                </tr>
              </thead>
              <tbody>
                <tr v-if="!activeComboMetric.flatLines.length" class="border-t border-gray-100">
                  <td colspan="6" class="px-3 py-3 text-center text-sm font-semibold text-slate-500">
                    Aún no hay productos seleccionados.
                  </td>
                </tr>

                <tr v-for="row in activeComboMetric.flatLines" :key="row.line.id" class="border-t border-gray-100">
                  <td class="px-3 py-3">
                    <p class="font-bold text-slate-700">{{ row.product?.name || 'Sin producto' }}</p>
                    <p class="text-[11px] font-semibold text-slate-400">{{ row.product?.brand || '-' }}</p>
                  </td>
                  <td class="px-3 py-3 font-semibold text-slate-700">{{ formatUnits(row.quantity) }}</td>
                  <td class="px-3 py-3 font-semibold text-slate-700">{{ formatMoney(row.lineCostTotal) }}</td>
                  <td class="px-3 py-3 font-semibold text-slate-700">{{ formatMoney(row.lineSaleTotal) }}</td>
                  <td class="px-3 py-3 font-semibold text-slate-700">{{ formatMoney(row.assignedTotal) }}</td>
                  <td class="px-3 py-3 font-semibold" :class="row.marginPct >= 0 ? 'text-emerald-600' : 'text-rose-600'">
                    {{ row.marginPct.toFixed(2) }}%
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <section class="space-y-3 rounded-xl border border-gray-100 bg-slate-50 p-4">
          <div class="flex items-center justify-between gap-2">
            <h3 class="text-sm font-black uppercase tracking-wide text-slate-600">Productos del combo</h3>
            <button class="ui-btn-secondary px-3 py-2" @click="addComponent(activeCombo)">
              + Agregar componente
            </button>
          </div>

          <article
            v-for="(componentRow, componentIndex) in activeComboMetric.components"
            :key="componentRow.component.id"
            class="rounded-xl border border-gray-200 bg-white p-3"
          >
            <div class="mb-3 flex items-center justify-between gap-2">
              <span class="inline-flex items-center rounded-full bg-slate-100 px-2 py-1 text-[11px] font-black text-slate-700">
                Componente {{ componentIndex + 1 }}
              </span>
              <button
                class="rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-bold text-rose-700 transition hover:bg-rose-100"
                @click="removeComponent(activeCombo, componentRow.component.id)"
              >
                Quitar componente
              </button>
            </div>

            <div class="mb-3">
              <label class="ui-label">Nombre del componente</label>
              <input
                v-model="componentRow.component.label"
                type="text"
                class="ui-input"
                placeholder="Ej. Cuaderno"
                @change="sanitizeCombo(activeCombo)"
              />
            </div>

            <div class="space-y-2">
              <CombosComboLineRow
                v-for="lineRow in componentRow.lines"
                :key="lineRow.line.id"
                :combo="activeCombo"
                :component="componentRow.component"
                :row="lineRow"
              />
            </div>

            <div class="mt-3 flex flex-wrap items-center gap-3">
              <button class="ui-btn-secondary px-3 py-2" @click="addLine(componentRow.component)">
                + Agregar producto
              </button>

              <span class="text-xs font-semibold text-slate-500">
                Total piezas: {{ formatUnits(componentRow.requiredUnits) }}
              </span>

              <span class="text-xs font-semibold" :class="componentRow.ready ? 'text-slate-500' : 'text-rose-600'">
                {{ componentRow.ready ? `Max por stock: ${formatUnits(componentRow.maxByStock)} bolsas` : "Selecciona al menos un producto" }}
              </span>
            </div>
          </article>
        </section>
      </div>
    </section>
  </div>
</template>
