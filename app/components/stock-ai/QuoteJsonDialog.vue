<script setup lang="ts">
import { useSupplierQuotesContext } from '~/composables/useSupplierQuotes'

// JSON of the open quote, to copy (F9-T9).
const { jsonModalOpen, jsonPreview, jsonCopied, closeJsonModal, copyJsonToClipboard } = useSupplierQuotesContext()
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
    <div v-if="jsonModalOpen" class="fixed inset-0 z-95">
      <button class="absolute inset-0 bg-slate-900/55" aria-label="Cerrar modal JSON" @click="closeJsonModal" />

      <div class="absolute inset-0 overflow-y-auto p-4 sm:p-6" @click.stop>
        <article class="mx-auto my-2 w-full max-w-4xl sm:my-8">
          <div class="rounded-[20px] bg-linear-to-br from-indigo-500 via-indigo-600 to-sky-500 p-px shadow-2xl">
            <div class="rounded-[19px] border border-white/40 bg-white p-5 sm:p-6">
              <div class="flex items-center justify-between gap-3">
                <div>
                  <p class="text-xs font-extrabold uppercase tracking-[0.16em] text-indigo-500">Export JSON</p>
                  <h3 class="mt-1 text-xl font-extrabold text-slate-800">Listado de productos</h3>
                </div>
                <button class="ui-btn-secondary px-3 py-2 text-xs" @click="closeJsonModal">Cerrar</button>
              </div>

              <div class="mt-4 rounded-xl border border-slate-200 bg-slate-950 p-3">
                <pre class="max-h-[52vh] overflow-auto text-xs leading-relaxed text-slate-100">{{ jsonPreview }}</pre>
              </div>

              <div class="mt-4 flex justify-end gap-2">
                <button class="ui-btn-secondary" @click="closeJsonModal">Cancelar</button>
                <button class="ui-btn min-w-[170px]" @click="copyJsonToClipboard">
                  {{ jsonCopied ? 'Copiado' : 'Copiar JSON' }}
                </button>
              </div>
            </div>
          </div>
        </article>
      </div>
    </div>
  </transition>
</template>
