<script setup lang="ts">
import { formatUnits } from '~/composables/stockAi/common'
import { useSupplierQuotesContext } from '~/composables/useSupplierQuotes'

// Result of the brand check: add or swap the existing product, or create it first (F9-T9).
const {
  brandCheckModalOpen,
  brandCheckMode,
  brandCheckProductName,
  brandCheckRequestedBrand,
  brandCheckMatch,
  brandCreateLoading,
  brandActionMode,
  brandActionLabel,
  brandMatchAlreadyInQuote,
  closeBrandCheckModal,
  addMatchedProductToQuote,
  createProductWithBrand
} = useSupplierQuotesContext()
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
    <div v-if="brandCheckModalOpen" class="fixed inset-0 z-96">
      <button class="absolute inset-0 bg-slate-900/55" aria-label="Cerrar modal marca" @click="closeBrandCheckModal" />

      <div class="absolute inset-0 overflow-y-auto p-4 sm:p-6" @click.stop>
        <article class="mx-auto my-2 w-full max-w-2xl sm:my-8">
          <div class="rounded-[20px] bg-linear-to-br from-indigo-500 via-indigo-600 to-sky-500 p-px shadow-2xl">
            <div class="rounded-[19px] border border-white/40 bg-white p-5 sm:p-6">
              <p class="text-xs font-extrabold uppercase tracking-[0.16em] text-indigo-500">Validación de marca</p>
              <h3 class="mt-2 text-xl font-extrabold text-slate-800">
                {{ brandCheckMode === 'exists' ? 'Producto encontrado' : 'Producto no encontrado' }}
              </h3>
              <p class="mt-2 text-sm text-slate-600">
                Flujo: <strong class="capitalize">{{ brandActionLabel }}</strong> ·
                Producto: <strong>{{ brandCheckProductName }}</strong> · Marca:
                <strong>{{ brandCheckRequestedBrand || 'Sin marca' }}</strong>
              </p>

              <div v-if="brandCheckMode === 'exists' && brandCheckMatch" class="mt-4 rounded-xl border border-emerald-100 bg-emerald-50 p-4">
                <p class="text-sm font-semibold text-emerald-700">
                  {{
                    brandActionMode === 'replace'
                      ? 'Sí existe un producto con esta marca. ¿Deseas reemplazar el producto actual en la cotización?'
                      : 'Sí existe un producto con esta marca. ¿Deseas agregar esta variante a la cotización?'
                  }}
                </p>
                <p class="mt-2 text-xs text-emerald-700">
                  ID: {{ brandCheckMatch.id }} · SKU: {{ brandCheckMatch.sku || '-' }} · Unidad: {{ brandCheckMatch.unit }}
                </p>
                <p class="mt-1 text-xs text-emerald-700">
                  Stock: {{ formatUnits(brandCheckMatch.stock_on_hand) }} · Costo prom: {{ formatMoney(brandCheckMatch.avg_cost) }}
                </p>
                <p v-if="brandMatchAlreadyInQuote" class="mt-2 text-xs font-semibold text-emerald-700">
                  {{
                    brandActionMode === 'replace'
                      ? 'La marca objetivo ya existe en la cotización actual.'
                      : 'Esta variante ya está agregada en la cotización actual.'
                  }}
                </p>
              </div>

              <div v-else class="mt-4 rounded-xl border border-amber-100 bg-amber-50 p-4">
                <p class="text-sm font-semibold text-amber-700">
                  No existe un producto con este nombre y marca.
                </p>
                <p class="mt-2 text-xs text-amber-700">
                  {{
                    brandActionMode === 'replace'
                      ? '¿Deseas crearlo y usarlo para reemplazar el producto actual?'
                      : '¿Deseas crearlo y agregarlo a la cotización?'
                  }}
                </p>
              </div>

              <div class="mt-5 flex justify-end gap-2">
                <button class="ui-btn-secondary" @click="closeBrandCheckModal">Cerrar</button>
                <button
                  v-if="brandCheckMode === 'exists'"
                  class="ui-btn min-w-[190px]"
                  :disabled="brandCreateLoading || brandMatchAlreadyInQuote"
                  @click="addMatchedProductToQuote"
                >
                  {{
                    brandMatchAlreadyInQuote
                      ? 'Ya agregado'
                      : brandCreateLoading
                        ? 'Agregando...'
                        : brandActionMode === 'replace'
                          ? 'Reemplazar en cotización'
                          : 'Agregar a cotización'
                  }}
                </button>
                <button
                  v-if="brandCheckMode === 'not_found'"
                  class="ui-btn min-w-[190px]"
                  :disabled="brandCreateLoading"
                  @click="createProductWithBrand"
                >
                  {{
                    brandCreateLoading
                      ? 'Creando...'
                      : brandActionMode === 'replace'
                        ? 'Crear y reemplazar'
                        : 'Crear y agregar'
                  }}
                </button>
              </div>
            </div>
          </div>
        </article>
      </div>
    </div>
  </transition>
</template>
