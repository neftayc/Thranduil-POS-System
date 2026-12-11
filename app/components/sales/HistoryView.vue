<script setup lang="ts">
const {
  salesHistory,
  totalSalesCount,
  totalItemsSold,
  totalRevenue,
  paymentLabel,
  openDetails,
  reverseSale,
} = useSalesPosContext();
</script>

<template>
  <div
    class="flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border border-gray-100 bg-white shadow-xs"
  >
    <header class="border-b border-gray-100 p-5 sm:p-6">
      <h3 class="text-lg font-bold text-slate-800">Historial de Ventas</h3>
      <p class="text-sm text-slate-500">
        Transacciones recientes registradas
      </p>
    </header>

    <div class="flex-1 overflow-y-auto p-5 sm:p-6">
      <div class="mb-6 grid grid-cols-1 gap-4 md:grid-cols-3">
        <div
          class="rounded-2xl border border-gray-100 bg-white p-5 shadow-xs"
        >
          <p
            class="text-xs font-bold uppercase tracking-widest text-slate-400"
          >
            Total ventas
          </p>
          <p class="mt-1 text-3xl font-bold text-slate-800">
            {{ totalSalesCount }}
          </p>
        </div>
        <div
          class="rounded-2xl border border-gray-100 bg-white p-5 shadow-xs"
        >
          <p
            class="text-xs font-bold uppercase tracking-widest text-slate-400"
          >
            Items vendidos
          </p>
          <p class="mt-1 text-3xl font-bold text-slate-800">
            {{ totalItemsSold }}
          </p>
        </div>
        <div
          class="rounded-2xl border border-gray-100 bg-white p-5 shadow-xs"
        >
          <p
            class="text-xs font-bold uppercase tracking-widest text-emerald-500"
          >
            Ingresos
          </p>
          <p class="mt-1 text-3xl font-bold text-emerald-600">
            {{ formatMoney(totalRevenue) }}
          </p>
        </div>
      </div>

      <div
        class="overflow-x-auto rounded-2xl border border-gray-100 bg-white shadow-xs"
      >
        <table class="min-w-[760px] w-full text-left">
          <thead
            class="bg-slate-50 text-xs font-bold uppercase tracking-wider text-slate-400"
          >
            <tr>
              <th class="px-8 py-5">Fecha</th>
              <th class="px-8 py-5">Cliente</th>
              <th class="px-8 py-5">Metodo</th>
              <th class="px-8 py-5 text-center">Items</th>
              <th class="px-8 py-5 text-right">Total</th>
              <th class="px-8 py-5 text-center">Accion</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-gray-50">
            <tr
              v-for="sale in salesHistory"
              :key="sale.id"
              class="border-b border-gray-50 bg-white transition-colors hover:bg-indigo-50/30"
            >
              <td class="px-8 py-5 text-sm font-medium text-slate-600">
                {{
                  formatDateTime(sale.created_at, {
                    fields: { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" },
                  })
                }}
              </td>
              <td class="px-8 py-5 text-sm">
                <span
                  :class="
                    sale.customers
                      ? 'font-semibold text-slate-700'
                      : 'text-slate-500 italic'
                  "
                >
                  {{ sale.customers?.name || "Consumidor Final" }}
                </span>
              </td>
              <td class="px-8 py-5 text-sm">
                <span
                  class="inline-flex rounded-full bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-600"
                >
                  {{ paymentLabel(sale.payment_method) }}
                </span>
              </td>
              <td class="px-8 py-5 text-center text-sm">
                <span
                  class="inline-flex rounded-full bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-500"
                >
                  {{ sale.sale_items?.length || 0 }}
                </span>
              </td>
              <td
                class="px-8 py-5 text-right text-sm font-bold text-emerald-600"
              >
                {{ formatMoney(Number(sale.total || 0)) }}
              </td>
              <td class="px-8 py-5 text-center">
                <button
                  class="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-gray-200 bg-white text-slate-500 shadow-xs transition-all hover:bg-gray-50 hover:text-indigo-600"
                  @click="openDetails(sale)"
                >
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="2"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                  >
                    <circle cx="11" cy="11" r="8" />
                    <path d="m21 21-4.3-4.3" />
                  </svg>
                </button>
                <span v-if="sale.status === 'voided'" class="ml-2 text-xs font-bold text-rose-600">Anulada</span>
                <template v-else>
                  <button class="ml-2 text-xs font-semibold text-slate-600 hover:text-rose-600" @click="reverseSale(sale, 'void')">
                    Anular
                  </button>
                  <button class="ml-2 text-xs font-semibold text-slate-600 hover:text-indigo-600" @click="reverseSale(sale, 'return')">
                    Devolver todo
                  </button>
                </template>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  </div>
</template>
