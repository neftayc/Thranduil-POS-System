<script setup lang="ts">
import { comboChecklist, formatUnits, pricingModeLabel, toneClasses } from "~/composables/combos/model"

// Combo cards; a click opens the editor (F9-T6).
const { filteredComboMetrics, comboSearch, openComboModal, removeCombo } = useKitWorkspaceContext()
</script>

<template>
  <section class="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
    <article
      v-for="(metric, index) in filteredComboMetrics"
      :key="metric.combo.id"
      class="group cursor-pointer overflow-hidden rounded-2xl border-2 bg-linear-to-b p-4 shadow-xs transition hover:-translate-y-1 hover:shadow-lg"
      :class="[toneClasses(metric.combo.tone).border, toneClasses(metric.combo.tone).card]"
      @click="openComboModal(metric.combo.id)"
    >
      <div class="-mx-4 -mt-4 mb-3 h-1.5" :class="toneClasses(metric.combo.tone).header" />

      <div class="flex items-start justify-between gap-2">
        <div class="min-w-0">
          <p class="text-xs font-black uppercase tracking-wider text-slate-500">Combo {{ index + 1 }}</p>
          <h3 class="truncate text-lg font-extrabold text-slate-800">{{ metric.combo.name || "Sin nombre" }}</h3>
          <p class="mt-1 truncate text-xs font-semibold text-slate-500">{{ metric.combo.note || "Sin descripción" }}</p>
        </div>

        <button
          class="rounded-lg border border-rose-200 bg-rose-50 px-2 py-1 text-[11px] font-bold text-rose-700 transition hover:bg-rose-100"
          @click.stop="removeCombo(metric.combo.id)"
        >
          Eliminar
        </button>
      </div>

      <div class="mt-3 grid grid-cols-2 gap-2">
        <article class="rounded-lg border border-white/80 bg-white/80 p-2">
          <p class="text-[10px] font-black uppercase tracking-wide text-slate-400">Precio combo</p>
          <p class="mt-1 text-lg font-black text-slate-800">{{ formatMoney(metric.comboPrice) }}</p>
        </article>

        <article class="rounded-lg border border-white/80 bg-white/80 p-2">
          <p class="text-[10px] font-black uppercase tracking-wide text-slate-400">Margen unit.</p>
          <p class="mt-1 text-lg font-black" :class="metric.unitMargin >= 0 ? 'text-emerald-600' : 'text-rose-600'">
            {{ formatMoney(metric.unitMargin) }}
          </p>
        </article>
      </div>

      <div class="mt-3 flex flex-wrap items-center gap-2 text-[11px] font-bold">
        <span class="rounded-full bg-white/90 px-2 py-1 text-slate-600">
          {{ pricingModeLabel(metric.combo.pricingMode) }}
        </span>
        <span class="rounded-full bg-white/90 px-2 py-1 text-slate-600">
          Max {{ formatUnits(metric.maxPossible) }} bolsas
        </span>
        <span class="rounded-full bg-white/90 px-2 py-1 text-slate-600">
          Plan {{ formatUnits(metric.plannedBags) }}
        </span>
      </div>

      <div class="mt-3 rounded-xl border bg-white/70 p-3" :class="[toneClasses(metric.combo.tone).border, toneClasses(metric.combo.tone).soft]">
        <p class="mb-2 text-[11px] font-black uppercase tracking-wide text-slate-500">Checklist de productos</p>
        <ul class="space-y-1">
          <li
            v-for="item in comboChecklist(metric).slice(0, 5)"
            :key="`${metric.combo.id}-${item}`"
            class="flex items-center gap-2 text-xs font-semibold text-slate-700"
          >
            <span
              class="inline-flex h-4 w-4 items-center justify-center rounded-sm border text-[10px]"
              :class="
                item.startsWith('Pendiente:')
                  ? 'border-amber-300 bg-amber-50 text-amber-700'
                  : 'border-emerald-300 bg-emerald-50 text-emerald-700'
              "
            >
              {{ item.startsWith('Pendiente:') ? "•" : "✓" }}
            </span>
            <span class="truncate" :class="item.startsWith('Pendiente:') ? 'text-amber-700' : ''">
              {{ item }}
            </span>
          </li>
          <li v-if="!comboChecklist(metric).length" class="text-xs font-semibold text-slate-400">Sin productos seleccionados</li>
          <li v-if="comboChecklist(metric).length > 5" class="text-xs font-bold text-slate-500">
            +{{ comboChecklist(metric).length - 5 }} productos más
          </li>
        </ul>
      </div>

      <button
        class="mt-3 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-extrabold text-slate-700 transition hover:border-slate-300 hover:bg-slate-50"
      >
        Gestionar en modal
      </button>
    </article>

    <article
      v-if="!filteredComboMetrics.length"
      class="md:col-span-2 xl:col-span-3 rounded-2xl border-2 border-dashed border-slate-300 bg-white p-8 text-center"
    >
      <p class="text-sm font-bold text-slate-600">No se encontraron combos para "{{ comboSearch }}".</p>
    </article>
  </section>
</template>
