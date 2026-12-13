<script setup lang="ts">
import { BOX_COLORS, COVER_COLORS, useSchoolOrder } from '~/composables/utiles/useSchoolOrder'

// Step 4: the order as it will be prepared, the price of the other brands and the hand-off to the POS.
const { orderLines, validLines, orderTotal, coverColor, boxType, boxColor, studentName, addStudentName, step, resetAll, sendToCart } = useSchoolOrder()

const boxColorHex = computed(() => BOX_COLORS.find((c) => c.id === boxColor.value)?.hex ?? '#3B82F6')
const coverColorHex = computed(() => COVER_COLORS.find((c) => c.id === coverColor.value)?.hex ?? '#E2E8F0')
const boxTypeLabel = computed(() => (boxType.value === 'bolsa' ? 'Bolsa' : boxType.value === 'caja' ? 'Caja' : 'Sin empaque'))
const name = computed(() => (addStudentName.value ? studentName.value.trim() : ''))
const withAlternatives = computed(() => orderLines.value.filter((l) => l.matched.alternatives.length))
</script>

<template>
  <div class="space-y-4">
    <div class="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
      <h3 class="mb-4 font-extrabold text-slate-800 text-lg">Vista previa del pedido</h3>

      <div class="flex flex-col items-center gap-6 lg:flex-row lg:items-start">
        <div class="flex flex-col items-center gap-3 shrink-0">
          <div
            class="flex h-48 w-52 flex-col items-center justify-center rounded-2xl"
            :class="boxType === 'sin_empaque' ? 'border-2 border-dashed border-slate-300 bg-slate-50' : 'bg-slate-50'"
          >
            <UIcon
              :name="boxType === 'caja' ? 'i-lucide-package' : boxType === 'bolsa' ? 'i-lucide-shopping-bag' : 'i-lucide-file-text'"
              class="size-28 drop-shadow-xl"
              :class="boxType === 'sin_empaque' ? 'text-slate-300' : ''"
              :style="boxType === 'sin_empaque' ? {} : { color: boxColorHex }"
            />
            <p v-if="boxType === 'sin_empaque'" class="mt-2 text-sm text-slate-400 font-medium">Pedido sin empaque</p>
            <p v-else-if="name" class="mt-2 max-w-44 truncate rounded bg-white/70 px-2 text-xs font-bold text-slate-800">{{ name }}</p>
          </div>

          <div class="flex flex-wrap justify-center gap-2">
            <span v-if="boxType !== 'sin_empaque'" class="flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-semibold text-slate-600 shadow-xs">
              <span class="h-3 w-3 rounded-full border border-slate-200 shrink-0" :style="{ backgroundColor: boxColorHex }" />
              {{ boxTypeLabel }} {{ boxColor }}
            </span>
            <span v-if="coverColor" class="flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-semibold text-slate-600 shadow-xs">
              <span class="h-3 w-3 rounded-full border border-slate-200 shrink-0" :style="{ backgroundColor: coverColorHex }" />
              Forro {{ coverColor }}
            </span>
            <span v-if="name" class="flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-semibold text-slate-600 shadow-xs">
              <UIcon name="i-lucide-user" class="size-3.5" /> {{ name.slice(0, 20) }}
            </span>
          </div>
        </div>

        <div class="flex-1 min-w-0 w-full">
          <table class="w-full text-sm">
            <thead>
              <tr class="border-b border-slate-100 text-xs font-extrabold uppercase tracking-wide text-slate-400">
                <th class="pb-2 text-left">Producto</th>
                <th class="pb-2 text-center">Cant.</th>
                <th class="pb-2 text-right">Precio</th>
                <th class="pb-2 text-right">Subtotal</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-50">
              <tr v-for="(line, idx) in validLines" :key="idx">
                <td class="py-2.5 pr-4">
                  <p class="font-semibold text-slate-800">{{ line.selected?.name }}</p>
                  <p class="text-xs text-slate-400">{{ line.selected?.unit }}</p>
                </td>
                <td class="py-2.5 text-center font-bold text-slate-700">{{ line.qty }}</td>
                <td class="py-2.5 text-right text-slate-600">{{ formatMoney(line.selected?.sale_price) }}</td>
                <td class="py-2.5 text-right font-bold text-slate-800">{{ formatMoney((line.selected?.sale_price || 0) * line.qty) }}</td>
              </tr>
            </tbody>
            <tfoot>
              <tr class="border-t-2 border-slate-200">
                <td colspan="3" class="pt-3 text-right text-sm font-bold text-slate-500 uppercase tracking-wide">Total</td>
                <td class="pt-3 text-right text-xl font-black text-indigo-700">{{ formatMoney(orderTotal) }}</td>
              </tr>
            </tfoot>
          </table>

          <div v-if="orderLines.length > validLines.length" class="mt-3 flex items-center gap-1.5 rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-xs text-amber-700">
            <UIcon name="i-lucide-triangle-alert" class="size-3.5 shrink-0" />
            {{ orderLines.length - validLines.length }} ítem(s) sin producto asignado no se incluirán en el pedido.
          </div>
        </div>
      </div>
    </div>

    <div v-if="withAlternatives.length" class="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
      <h3 class="mb-3 font-bold text-slate-800">💰 Comparación de precios por marca</h3>
      <div class="space-y-3">
        <div v-for="(line, idx) in withAlternatives" :key="idx" class="rounded-xl border border-slate-100 bg-slate-50 p-3">
          <p class="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">{{ line.matched.requested_item }}</p>
          <div class="flex flex-wrap gap-2">
            <div
              v-for="(option, i) in [line.matched.best_match, ...line.matched.alternatives].filter(Boolean)"
              :key="i"
              class="flex items-center gap-2 rounded-lg bg-white border border-slate-200 px-3 py-2 shadow-xs"
            >
              <div>
                <p class="text-xs font-semibold text-slate-700">{{ option!.name }}</p>
                <p class="text-xs text-slate-400">Stock: {{ option!.stock_on_hand }}</p>
              </div>
              <p class="text-sm font-black ml-2" :class="i === 0 && line.matched.best_match ? 'text-indigo-700' : 'text-slate-600'">
                {{ formatMoney(option!.sale_price) }}
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>

    <div class="flex flex-wrap items-center justify-between gap-3">
      <button class="ui-btn-secondary" @click="step = 3">← Volver</button>
      <div class="flex gap-3">
        <button class="ui-btn-secondary" @click="resetAll">🔄 Nuevo pedido</button>
        <button class="ui-btn h-11! px-8!" @click="sendToCart">🛒 Enviar al carrito de ventas</button>
      </div>
    </div>
  </div>
</template>
