<script setup lang="ts">
import type { ComboMetrics, ComboPlan } from "~/composables/combos/model"

// «Precio del combo»: modes base_cost, plus10 and absolute, summary and «Convertir en kit» (F9-T6).
const props = defineProps<{ metric: ComboMetrics }>()
const { session, convertingKit, sanitizeCombo, convertToKit } = useKitWorkspaceContext()

// The plan is workspace state (useKitWorkspace), edited in place as in the original page.
const combo = computed<ComboPlan>(() => props.metric.combo)
</script>

<template>
  <section class="rounded-xl border border-gray-100 bg-slate-50 p-4">
    <h3 class="text-sm font-black uppercase tracking-wide text-slate-600">Precio del combo</h3>

    <div class="mt-3 grid grid-cols-1 gap-3 md:grid-cols-3">
      <label
        class="rounded-xl border bg-white p-3 text-sm font-semibold text-slate-700 transition"
        :class="combo.pricingMode === 'base_cost' ? 'border-indigo-400 ring-2 ring-indigo-100' : 'border-gray-200'"
      >
        <span class="flex items-center gap-2">
          <input v-model="combo.pricingMode" type="radio" value="base_cost" @change="sanitizeCombo(combo)" />
          1. Base compra
        </span>
        <p class="mt-2 text-xs font-bold text-slate-500">Total: {{ formatMoney(metric.baseCostTotal) }}</p>
      </label>

      <label
        class="rounded-xl border bg-white p-3 text-sm font-semibold text-slate-700 transition"
        :class="combo.pricingMode === 'plus10' ? 'border-indigo-400 ring-2 ring-indigo-100' : 'border-gray-200'"
      >
        <span class="flex items-center gap-2">
          <input v-model="combo.pricingMode" type="radio" value="plus10" @change="sanitizeCombo(combo)" />
          2. Ganancia 10%
        </span>
        <p class="mt-2 text-xs font-bold text-slate-500">Total: {{ formatMoney(metric.baseCostTotal * 1.1) }}</p>
      </label>

      <label
        class="rounded-xl border bg-white p-3 text-sm font-semibold text-slate-700 transition"
        :class="combo.pricingMode === 'absolute' ? 'border-indigo-400 ring-2 ring-indigo-100' : 'border-gray-200'"
      >
        <span class="flex items-center gap-2">
          <input v-model="combo.pricingMode" type="radio" value="absolute" @change="sanitizeCombo(combo)" />
          3. Precio absoluto
        </span>
        <input
          v-model.number="combo.absolutePrice"
          type="number"
          min="0"
          step="0.5"
          class="ui-input mt-2"
          :disabled="combo.pricingMode !== 'absolute'"
          placeholder="Define precio del combo"
          @change="sanitizeCombo(combo)"
        />
      </label>
    </div>

    <div class="mt-4 grid grid-cols-1 gap-3 md:grid-cols-4">
      <article class="rounded-lg border border-gray-100 bg-white p-3">
        <p class="text-[11px] font-black uppercase tracking-wide text-slate-400">Base compra</p>
        <p class="mt-1 text-sm font-bold text-slate-700">{{ formatMoney(metric.baseCostTotal) }}</p>
      </article>

      <article class="rounded-lg border border-gray-100 bg-white p-3">
        <p class="text-[11px] font-black uppercase tracking-wide text-slate-400">Precio combo</p>
        <p class="mt-1 text-sm font-bold text-slate-700">{{ formatMoney(metric.comboPrice) }}</p>
      </article>

      <article class="rounded-lg border border-gray-100 bg-white p-3">
        <p class="text-[11px] font-black uppercase tracking-wide text-slate-400">Margen unitario</p>
        <p class="mt-1 text-sm font-bold" :class="metric.unitMargin >= 0 ? 'text-emerald-600' : 'text-rose-600'">
          {{ formatMoney(metric.unitMargin) }}
        </p>
      </article>

      <article class="rounded-lg border border-gray-100 bg-white p-3">
        <p class="text-[11px] font-black uppercase tracking-wide text-slate-400">Margen %</p>
        <p class="mt-1 text-sm font-bold" :class="metric.marginPct >= 0 ? 'text-emerald-600' : 'text-rose-600'">
          {{ metric.marginPct.toFixed(2) }}%
        </p>
      </article>
    </div>
    <div v-if="session.can('products.edit')" class="mt-3 flex justify-end">
      <button class="ui-btn" :disabled="convertingKit" @click="convertToKit(metric)">
        {{ convertingKit ? "Creando kit..." : "Convertir en kit" }}
      </button>
    </div>
  </section>
</template>
