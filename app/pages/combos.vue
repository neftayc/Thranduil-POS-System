<script setup lang="ts">
import { formatUnits } from "~/composables/combos/model"

definePageMeta({ permission: 'kits.plan' })

// Kit planner: actions, totals and stock crossing; the cards and the editor live in components/combos (F9-T6).
const {
  loading,
  message,
  comboSearch,
  comboSaveState,
  comboSaveLabel,
  totals,
  stockUsageRows,
  stockConflicts,
  addCombo,
  useStarterCombos,
  loadProducts,
  applySuggestedPlan,
  applyMaxPlan,
  clearSelections,
  persistComboPlans,
} = provideKitWorkspace()
</script>

<template>
  <div class="space-y-6">
    <section class="ui-card">
      <div class="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 class="ui-heading">Combos</h1>
          <p class="ui-subtitle">
            Cada combo está en una tarjeta. Haz click para gestionar productos y
            precios dentro del modal.
          </p>
        </div>

      </div>

      <div class="mt-4 grid grid-cols-1 gap-3 xl:grid-cols-[1fr_360px]">
        <div class="flex flex-wrap gap-2">
          <button class="ui-btn" @click="addCombo">+ Agregar combo</button>
          <button class="ui-btn-secondary" :disabled="loading" @click="useStarterCombos">
            Cargar combos base
          </button>
          <button class="ui-btn-secondary" :disabled="loading" @click="loadProducts">
            {{ loading ? "Cargando..." : "Recargar stock" }}
          </button>
          <button class="ui-btn-secondary" :disabled="loading" @click="applySuggestedPlan">
            Plan sugerido
          </button>
          <button class="ui-btn-secondary" :disabled="loading" @click="applyMaxPlan">
            Usar máximo posible
          </button>
          <button class="ui-btn-secondary" :disabled="loading" @click="clearSelections">
            Limpiar selección
          </button>
          <button
            class="ui-btn-secondary"
            :disabled="loading || comboSaveState === 'saving'"
            @click="persistComboPlans"
          >
            {{ comboSaveState === "saving" ? "Guardando..." : "Guardar ahora" }}
          </button>
        </div>

        <div class="relative">
          <input
            v-model="comboSearch"
            type="text"
            class="ui-input pl-10"
            placeholder="Buscar combo, nota o producto"
          />
          <svg
            class="pointer-events-none absolute left-3 top-3 h-5 w-5 text-slate-400"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              stroke-linecap="round"
              stroke-linejoin="round"
              stroke-width="2"
              d="M21 21l-5.2-5.2m2.2-4.8a7 7 0 11-14 0 7 7 0 0114 0z"
            />
          </svg>
          <p
            class="mt-1 text-xs font-semibold"
            :class="
              comboSaveState === 'error'
                ? 'text-rose-600'
                : comboSaveState === 'saved'
                  ? 'text-emerald-600'
                  : 'text-slate-500'
            "
          >
            {{ comboSaveLabel }}
          </p>
        </div>
      </div>

      <div class="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
        <article class="rounded-xl border border-gray-100 bg-slate-50 p-4">
          <p class="text-xs font-bold uppercase tracking-wider text-slate-400">Bolsas a preparar</p>
          <p class="mt-2 text-2xl font-bold text-slate-800">{{ formatUnits(totals.totalBags) }}</p>
        </article>

        <article class="rounded-xl border border-gray-100 bg-slate-50 p-4">
          <p class="text-xs font-bold uppercase tracking-wider text-slate-400">Ingreso proyectado</p>
          <p class="mt-2 text-2xl font-bold text-slate-800">{{ formatMoney(totals.revenue) }}</p>
        </article>

        <article class="rounded-xl border border-gray-100 bg-slate-50 p-4">
          <p class="text-xs font-bold uppercase tracking-wider text-slate-400">Costo estimado</p>
          <p class="mt-2 text-2xl font-bold text-slate-800">{{ formatMoney(totals.estimatedCost) }}</p>
        </article>

        <article class="rounded-xl border border-gray-100 bg-slate-50 p-4">
          <p class="text-xs font-bold uppercase tracking-wider text-slate-400">Margen estimado</p>
          <p class="mt-2 text-2xl font-bold" :class="totals.margin >= 0 ? 'text-emerald-600' : 'text-rose-600'">
            {{ formatMoney(totals.margin) }}
          </p>
          <p class="mt-1 text-xs font-semibold text-slate-500">{{ totals.marginPct.toFixed(2) }}%</p>
        </article>
      </div>
    </section>

    <div v-if="message" class="ui-alert-error">{{ message }}</div>

    <CombosComboList />

    <section class="ui-table-wrap">
      <div class="flex items-center justify-between gap-3 border-b border-gray-100 p-6">
        <div>
          <h3 class="text-lg font-bold text-slate-800">Cruce de stock entre combos</h3>
          <p class="text-xs font-semibold uppercase tracking-wide text-slate-400">
            Verifica si un mismo producto quedó sobreasignado.
          </p>
        </div>

        <span
          class="rounded-full px-3 py-1 text-xs font-bold"
          :class="stockConflicts.length ? 'bg-rose-100 text-rose-700' : 'bg-emerald-100 text-emerald-700'"
        >
          {{ stockConflicts.length ? `${stockConflicts.length} conflicto(s)` : "Sin conflictos" }}
        </span>
      </div>

      <table class="ui-table">
        <thead>
          <tr>
            <th>Producto</th>
            <th>Usado en combos</th>
            <th>Stock</th>
            <th>Requerido</th>
            <th>Saldo</th>
          </tr>
        </thead>
        <tbody>
          <tr v-if="!stockUsageRows.length">
            <td colspan="5" class="text-center text-sm font-semibold text-slate-500">
              Define la cantidad de bolsas para empezar el cruce de stock.
            </td>
          </tr>

          <tr v-for="row in stockUsageRows" :key="row.productId">
            <td>
              <p class="font-bold text-slate-700">{{ row.product.name }}</p>
              <p class="text-xs font-semibold text-slate-400">{{ row.product.brand || "Sin marca" }}</p>
            </td>
            <td>{{ row.comboNames }}</td>
            <td>{{ formatUnits(row.availableUnits) }}</td>
            <td>{{ formatUnits(row.requiredUnits) }}</td>
            <td class="font-bold" :class="row.overflowUnits > 0 ? 'text-rose-600' : 'text-emerald-600'">
              {{ row.overflowUnits > 0 ? `Faltan ${formatUnits(row.overflowUnits)}` : `Sobran ${formatUnits(row.remainingUnits)}` }}
            </td>
          </tr>
        </tbody>
      </table>
    </section>

    <CombosComboEditor />
  </div>
</template>
