<script setup lang="ts">
const {
  cart,
  cashSession,
  toggleCash,
  editingPriceIndex,
  total,
  message,
  messageIsError,
  loading,
  decrementItemQty,
  incrementItemQty,
  onCartQtyChange,
  startEditingPrice,
  stopEditingPrice,
  removeFromCart,
  askSaleConfirmation,
} = useSalesPosContext();
</script>

<template>
  <aside
    class="flex h-full min-h-0 flex-col overflow-hidden rounded-2xl border border-gray-100 bg-white shadow-lg lg:max-h-full"
  >
    <div class="border-b border-gray-100 bg-white p-6">
      <h3 class="text-lg font-bold text-slate-800">Ticket Actual</h3>
      <p
        class="mt-1 text-xs font-bold uppercase tracking-wide text-slate-400"
      >
        #ORD-{{ String(Date.now()).slice(-4) }}
      </p>
      <div class="mt-3 flex items-center justify-between gap-2 text-xs">
        <span v-if="cashSession" class="font-semibold text-emerald-700">
          Caja abierta · esperado S/ {{ cashSession.expected }}
        </span>
        <span v-else class="font-semibold text-slate-500">Caja cerrada</span>
        <button
          type="button"
          class="rounded-lg border border-gray-200 px-2 py-1 font-semibold text-slate-700 hover:bg-slate-50"
          @click="toggleCash"
        >
          {{ cashSession ? "Cerrar caja" : "Abrir caja" }}
        </button>
      </div>
    </div>

    <div class="flex-1 space-y-3 overflow-y-auto p-4">
      <article
        v-for="(item, index) in cart"
        :key="`${item.product_id}-${item.unit_name}-${index}`"
        class="flex items-center justify-between gap-3 rounded-xl border border-transparent p-3 transition-all hover:border-gray-100 hover:bg-slate-50"
      >
        <div class="flex min-w-0 items-center gap-3">
          <div
            class="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-lg text-indigo-600"
          >
            {{
              ["📒", "🎒", "✏️", "🎨", "✂️", "🖊️", "📏", "🧴"][index % 8]
            }}
          </div>
          <div class="min-w-0">
            <p class="truncate text-sm font-bold text-slate-800">
              {{ item.name }}
            </p>
            <p class="text-xs text-slate-500">
              x{{ Number(item.qty).toFixed(0) }} unidades
            </p>
            <div class="mt-1 flex items-center gap-1">
              <button
                class="inline-flex h-5 w-5 items-center justify-center rounded-sm bg-slate-100 text-xs font-bold text-slate-500 hover:bg-slate-200"
                @click="decrementItemQty(item, index)"
              >
                -
              </button>
              <input
                v-model.number="item.qty"
                type="number"
                class="w-10 rounded-sm border border-gray-200 bg-white px-1 py-0.5 text-center text-xs font-semibold text-slate-700 focus:border-indigo-500 focus:outline-hidden"
                @change="onCartQtyChange(item, index)"
              />
              <button
                class="inline-flex h-5 w-5 items-center justify-center rounded-sm bg-slate-100 text-xs font-bold text-slate-500 hover:bg-slate-200"
                @click="incrementItemQty(item, index)"
              >
                +
              </button>
            </div>
          </div>
        </div>

        <div class="text-right">
          <p
            class="cursor-pointer text-sm font-bold text-slate-900"
            title="Doble click para editar precio"
            @dblclick="startEditingPrice(index)"
          >
            {{
              formatMoney(
                Number(item.qty || 0) * Number(item.price_unit || 0),
              )
            }}
          </p>
          <input
            v-if="editingPriceIndex === index"
            :id="`price-input-${index}`"
            v-model.number="item.price_unit"
            type="number"
            step="0.01"
            class="mt-1 w-24 rounded-sm border border-emerald-300 bg-white px-2 py-1 text-right text-xs font-bold text-emerald-600 focus:border-emerald-500 focus:outline-hidden"
            @blur="stopEditingPrice(item)"
            @keydown.enter="stopEditingPrice(item)"
          />
          <button
            class="mt-1 block w-full text-right text-xs text-rose-500 hover:text-rose-600"
            @click="removeFromCart(index)"
          >
            Quitar
          </button>
        </div>
      </article>

      <div
        v-if="!cart.length"
        class="flex h-full min-h-[220px] items-center justify-center rounded-xl border-2 border-dashed border-gray-200 bg-slate-50 text-center text-sm text-slate-500"
      >
        Agrega productos para iniciar la venta.
      </div>
    </div>

    <footer class="space-y-4 border-t border-gray-100 bg-slate-50 p-6">
      <div
        class="flex items-center justify-between text-sm font-bold text-slate-500"
      >
        <span>Subtotal</span>
        <span>{{ formatMoney(total) }}</span>
      </div>
      <div
        class="flex items-center justify-between text-[2rem] font-black text-slate-900"
      >
        <span>Total</span>
        <span>{{ formatMoney(total) }}</span>
      </div>

      <div
        v-if="message"
        class="rounded-xl border px-3 py-2 text-sm font-medium"
        :class="
          messageIsError
            ? 'border-rose-200 bg-rose-50 text-rose-600'
            : 'border-emerald-200 bg-emerald-50 text-emerald-600'
        "
      >
        {{ message }}
      </div>

      <button
        class="w-full rounded-xl bg-indigo-600 px-4 py-4 text-xl font-bold text-white shadow-lg shadow-indigo-500/30 transition-all hover:bg-indigo-700 active:scale-95 disabled:cursor-not-allowed disabled:opacity-50"
        :disabled="!cart.length || loading"
        @click="askSaleConfirmation"
      >
        {{ loading ? "Procesando..." : "Cobrar" }}
      </button>
    </footer>
  </aside>
</template>
