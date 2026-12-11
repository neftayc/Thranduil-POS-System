<script setup lang="ts">
const {
  showDetails,
  selectedSale,
  closeDetails,
  paymentLabel,
  formatHistoryQty,
  formatHistoryUnit,
  formatHistoryPrice,
} = useSalesPosContext();
</script>

<template>
  <Teleport to="body">
    <div
      v-if="showDetails"
      class="fixed inset-0 z-1000 flex items-center justify-center p-3 sm:p-4"
    >
      <div
        class="absolute inset-0 bg-slate-900/55 backdrop-blur-md"
        @click="closeDetails"
      ></div>

      <div
        class="relative flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
      >
        <div
          class="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-4 py-3 sm:px-6 sm:py-4"
        >
          <div>
            <h3 class="text-lg font-bold text-slate-800">Detalle de Venta</h3>
            <p class="flex gap-2 text-sm text-slate-400">
              <span>{{
                formatDateTime(selectedSale?.created_at, {
                  fields: { year: "numeric", month: "long", day: "numeric", hour: "2-digit", minute: "2-digit" },
                })
              }}</span>
            </p>
          </div>
          <button
            class="rounded-lg p-2 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-800"
            @click="closeDetails"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
            >
              <path d="M18 6 6 18" />
              <path d="m6 6 12 12" />
            </svg>
          </button>
        </div>

        <div class="flex-1 overflow-y-auto p-0">
          <div
            class="grid grid-cols-1 gap-4 border-b border-slate-200 bg-slate-50 px-4 py-4 text-sm sm:grid-cols-2 sm:px-6"
          >
            <div>
              <span
                class="mb-1 block text-xs font-semibold uppercase text-slate-500"
                >Cliente</span
              >
              <span class="text-slate-700">{{
                selectedSale?.customers?.name || "Consumidor Final"
              }}</span>
            </div>
            <div>
              <span
                class="mb-1 block text-xs font-semibold uppercase text-slate-500"
                >Pago</span
              >
              <span class="text-slate-700">{{
                paymentLabel(selectedSale?.payment_method || "efectivo")
              }}</span>
            </div>
          </div>

          <div class="overflow-x-auto">
            <table
              class="w-full min-w-[620px] text-left text-sm text-slate-600"
            >
              <thead
                class="sticky top-0 border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500"
              >
                <tr>
                  <th class="px-4 py-3 font-semibold sm:px-6">Producto</th>
                  <th class="px-4 py-3 text-right font-semibold sm:px-6">
                    Cant.
                  </th>
                  <th class="px-4 py-3 text-right font-semibold sm:px-6">
                    Precio
                  </th>
                  <th class="px-4 py-3 text-right font-semibold sm:px-6">
                    Total
                  </th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-200">
                <tr
                  v-for="item in selectedSale?.sale_items"
                  :key="item.id"
                  class="hover:bg-indigo-50/30"
                >
                  <td class="px-4 py-3 font-medium text-slate-700 sm:px-6">
                    {{ item.products?.name || "Producto Desconocido" }}
                    <span class="block font-mono text-xs text-slate-500">{{
                      item.products?.sku
                    }}</span>
                  </td>
                  <td class="px-4 py-3 text-right font-mono sm:px-6">
                    {{ formatHistoryQty(item) }} {{ formatHistoryUnit(item) }}
                  </td>
                  <td
                    class="px-4 py-3 text-right font-mono text-slate-400 sm:px-6"
                  >
                    {{ formatHistoryPrice(item) }}
                  </td>
                  <td
                    class="px-4 py-3 text-right font-semibold text-emerald-600 sm:px-6"
                  >
                    {{ formatMoney(Number(item.total)) }}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        <div
          class="flex flex-col gap-2 border-t border-slate-200 bg-slate-50 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6"
        >
          <div class="font-mono text-xs text-slate-500">
            ID: {{ selectedSale?.id.slice(0, 8) }}...
          </div>
          <div class="w-full text-left sm:w-auto sm:text-right">
            <span class="mr-3 text-sm text-slate-400">Total Venta:</span>
            <span class="text-xl font-bold text-indigo-600">
              {{ formatMoney(Number(selectedSale?.total || 0)) }}
            </span>
          </div>
        </div>
      </div>
    </div>
  </Teleport>
</template>
