<script setup lang="ts">
import { heldSaleTotal } from "~/composables/sales/model";

const {
  activeTab,
  heldSales,
  heldSalesCount,
  selectedHeldSaleId,
  selectedHeldSale,
  paymentMethods,
  checkoutPaymentMethod,
  checkoutMessage,
  checkoutMessageIsError,
  checkoutLoading,
  customerNameById,
  selectHeldSale,
  editHeldSale,
  removeHeldSale,
  editSelectedHeldSale,
  chargeSelectedHeldSale,
} = useSalesPosContext();
</script>

<template>
  <div
    class="grid min-h-0 flex-1 grid-cols-1 gap-6 lg:grid-cols-[1fr_380px]"
  >
    <section
      class="min-h-0 overflow-y-auto rounded-2xl border border-gray-100 bg-white p-5 shadow-xs sm:p-6"
    >
      <div class="mb-5 flex items-center justify-between gap-3">
        <div>
          <h3 class="text-lg font-bold text-slate-800">Pedidos Pendientes</h3>
          <p class="text-sm text-slate-500">
            {{ heldSalesCount }} pedidos por cobrar
          </p>
        </div>
      </div>

      <div
        v-if="heldSales.length"
        class="grid gap-3 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2"
      >
        <article
          v-for="sale in heldSales"
          :key="sale.id"
          class="cursor-pointer rounded-2xl border p-4 transition-all"
          :class="
            selectedHeldSaleId === sale.id
              ? 'border-indigo-200 bg-indigo-50 ring-2 ring-indigo-500/20'
              : 'border-gray-100 bg-white hover:-translate-y-1 hover:border-indigo-100 hover:shadow-lg'
          "
          @click="selectHeldSale(sale.id)"
        >
          <div class="mb-2 flex items-start justify-between gap-3">
            <p class="line-clamp-1 text-sm font-bold text-slate-800">
              {{ sale.name }}
            </p>
            <span class="text-sm font-bold text-indigo-600">
              {{ formatMoney(heldSaleTotal(sale)) }}
            </span>
          </div>
          <p class="mb-1 text-xs text-slate-500">
            {{ customerNameById(sale.customer_id) }}
          </p>
          <p class="mb-3 text-xs text-slate-400">
            {{ formatDateTime(sale.updated_at, { fields: DATE_FIELDS.numericDateTime }) }}
          </p>
          <div class="grid grid-cols-2 gap-2">
            <button
              class="rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-600 transition-all hover:bg-gray-50"
              @click.stop="editHeldSale(sale.id)"
            >
              Editar
            </button>
            <button
              class="rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-600 transition-all hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600"
              @click.stop="removeHeldSale(sale.id)"
            >
              Eliminar
            </button>
          </div>
        </article>
      </div>
      <div
        v-else
        class="rounded-2xl border-2 border-dashed border-gray-200 bg-white px-4 py-10 text-center text-sm text-slate-500"
      >
        <p>No hay pedidos pendientes.</p>
        <button
          class="mt-2 text-sm font-bold text-indigo-600 hover:text-indigo-700"
          @click="activeTab = 'pos'"
        >
          Crear nuevo pedido
        </button>
      </div>
    </section>

    <aside
      class="flex min-h-0 flex-col overflow-hidden rounded-2xl border border-gray-100 bg-white shadow-lg"
    >
      <template v-if="selectedHeldSale">
        <div class="border-b border-gray-100 p-6">
          <h3 class="text-lg font-bold text-slate-800">Ticket del Pedido</h3>
          <p class="mt-1 text-xs font-bold uppercase text-slate-400">
            {{ selectedHeldSale.name }}
          </p>
        </div>

        <div class="flex-1 space-y-3 overflow-y-auto p-4">
          <article
            v-for="(item, index) in selectedHeldSale.items"
            :key="`${item.product_id}-${index}`"
            class="flex items-center justify-between rounded-xl border border-transparent p-3 transition-all hover:border-gray-100 hover:bg-slate-50"
          >
            <div class="min-w-0">
              <p class="truncate text-sm font-bold text-slate-800">
                {{ item.name }}
              </p>
              <p class="text-xs text-slate-500">
                {{ Number(item.qty).toFixed(2) }} x
                {{ formatMoney(item.price_unit) }}
              </p>
            </div>
            <p class="text-sm font-bold text-slate-900">
              {{
                formatMoney(
                  Number(item.qty || 0) * Number(item.price_unit || 0),
                )
              }}
            </p>
          </article>
        </div>

        <div class="space-y-4 border-t border-gray-100 bg-slate-50 p-6">
          <div>
            <label class="mb-1.5 block text-xs font-bold text-slate-400"
              >Metodo de pago</label
            >
            <select v-model="checkoutPaymentMethod" class="ui-select">
              <option
                v-for="method in paymentMethods"
                :key="method.code"
                :value="method.code"
              >
                {{ method.label }}
              </option>
            </select>
          </div>

          <div
            class="flex items-center justify-between text-xl font-bold text-slate-900"
          >
            <span>Total</span>
            <span>{{
              formatMoney(heldSaleTotal(selectedHeldSale))
            }}</span>
          </div>

          <p
            v-if="checkoutMessage"
            class="rounded-xl border px-3 py-2 text-center text-sm font-medium"
            :class="
              checkoutMessageIsError
                ? 'border-rose-200 bg-rose-50 text-rose-600'
                : 'border-emerald-200 bg-emerald-50 text-emerald-600'
            "
          >
            {{ checkoutMessage }}
          </p>

          <div class="grid grid-cols-1 gap-2">
            <button
              class="rounded-xl border border-gray-200 bg-white px-4 py-3 text-sm font-bold text-slate-600 shadow-xs transition-all hover:bg-gray-50"
              @click="editSelectedHeldSale"
            >
              Editar en TPV
            </button>
            <button
              class="rounded-xl bg-indigo-600 px-4 py-3 text-sm font-bold text-white shadow-lg shadow-indigo-500/30 transition-all hover:bg-indigo-700 active:scale-95 disabled:cursor-not-allowed disabled:opacity-50"
              :disabled="checkoutLoading"
              @click="chargeSelectedHeldSale"
            >
              {{ checkoutLoading ? "Procesando..." : "Confirmar Cobro" }}
            </button>
          </div>
        </div>
      </template>

      <template v-else>
        <div
          class="flex h-full items-center justify-center p-6 text-center text-sm text-slate-500"
        >
          Selecciona un pedido para ver su ticket y confirmar el cobro.
        </div>
      </template>
    </aside>
  </div>
</template>
