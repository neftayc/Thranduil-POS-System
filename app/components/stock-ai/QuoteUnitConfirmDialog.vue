<script setup lang="ts">
import { formatUnits } from '~/composables/stockAi/common'
import { useSupplierQuotesContext } from '~/composables/useSupplierQuotes'

// Confirms rounding a line up to whole presentations when its unit changes (F9-T9).
const { confirmUnitModalOpen, confirmUnitModalBody, pendingUnitChange, closeUnitModal, applyPendingUnitChange } =
  useSupplierQuotesContext()
</script>

<template>
  <transition
    enter-active-class="transition duration-200"
    enter-from-class="opacity-0 scale-95"
    enter-to-class="opacity-100 scale-100"
    leave-active-class="transition duration-150"
    leave-from-class="opacity-100 scale-100"
    leave-to-class="opacity-0 scale-95"
  >
    <div v-if="confirmUnitModalOpen" class="fixed inset-0 z-90">
      <button class="absolute inset-0 bg-slate-900/55" aria-label="Cerrar modal" @click="closeUnitModal" />

      <div class="absolute inset-0 overflow-y-auto p-4 sm:p-6" @click.stop>
        <article class="mx-auto my-2 w-full max-w-2xl sm:my-8">
          <div class="rounded-[20px] bg-linear-to-br from-indigo-500 via-indigo-600 to-sky-500 p-px shadow-2xl">
            <div class="rounded-[19px] border border-white/40 bg-white p-5 sm:p-6">
              <p class="text-xs font-extrabold uppercase tracking-[0.16em] text-indigo-500">Ajuste de presentación</p>
              <h3 class="mt-2 text-xl font-extrabold text-slate-800">Confirmar redondeo de cantidad</h3>
              <p class="mt-3 text-sm leading-relaxed text-slate-600">
                {{ confirmUnitModalBody }}
              </p>

              <div v-if="pendingUnitChange" class="mt-4 grid gap-2 sm:grid-cols-3">
                <div class="rounded-xl border border-slate-100 bg-slate-50 px-3 py-2">
                  <p class="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Cantidad actual</p>
                  <p class="mt-1 text-lg font-extrabold text-slate-800">
                    {{ formatUnits(pendingUnitChange.current_base_qty) }} u.
                  </p>
                </div>
                <div class="rounded-xl border border-amber-100 bg-amber-50 px-3 py-2">
                  <p class="text-[11px] font-semibold uppercase tracking-wide text-amber-600">Aumento requerido</p>
                  <p class="mt-1 text-lg font-extrabold text-amber-700">
                    +{{ formatUnits(pendingUnitChange.missing_base_qty) }} u.
                  </p>
                </div>
                <div class="rounded-xl border border-indigo-100 bg-indigo-50 px-3 py-2">
                  <p class="text-[11px] font-semibold uppercase tracking-wide text-indigo-600">Nuevo total</p>
                  <p class="mt-1 text-lg font-extrabold text-indigo-700">
                    {{ formatUnits(pendingUnitChange.adjusted_presentation_qty) }} {{ pendingUnitChange.next_unit }}
                  </p>
                </div>
              </div>

              <div class="mt-5 flex justify-end gap-2">
                <button class="ui-btn-secondary" @click="closeUnitModal">Cancelar</button>
                <button class="ui-btn min-w-[190px]" @click="applyPendingUnitChange">
                  Confirmar ajuste
                </button>
              </div>
            </div>
          </div>
        </article>
      </div>
    </div>
  </transition>
</template>
