<script setup lang="ts">
const { salesSummary, summaryByMethod, summaryTopProducts } = useSalesPosContext();
</script>

<template>
  <div
    class="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto"
  >
    <section class="grid grid-cols-1 gap-4 md:grid-cols-3">
      <article
        class="rounded-2xl border border-gray-100 bg-white p-5 shadow-xs"
      >
        <p class="text-xs font-bold uppercase tracking-widest text-slate-400">
          Ventas registradas
        </p>
        <p class="mt-1 text-3xl font-bold text-slate-800">
          {{ salesSummary?.salesCount ?? 0 }}
        </p>
      </article>
      <article
        class="rounded-2xl border border-gray-100 bg-white p-5 shadow-xs"
      >
        <p class="text-xs font-bold uppercase tracking-widest text-slate-400">
          Ingreso total
        </p>
        <p class="mt-1 text-3xl font-bold text-emerald-600">
          {{ formatMoney(toNumber(salesSummary?.revenue, 0)) }}
        </p>
      </article>
      <article
        class="rounded-2xl border border-gray-100 bg-white p-5 shadow-xs"
      >
        <p class="text-xs font-bold uppercase tracking-widest text-slate-400">
          Ticket promedio
        </p>
        <p class="mt-1 text-3xl font-bold text-indigo-600">
          {{ formatMoney(toNumber(salesSummary?.avgTicket, 0)) }}
        </p>
      </article>
    </section>

    <section class="grid grid-cols-1 gap-6 lg:grid-cols-2">
      <div
        class="overflow-hidden rounded-2xl border border-gray-100 bg-white shadow-xs"
      >
        <div class="border-b border-gray-100 p-5">
          <h3 class="text-lg font-bold text-slate-800">Ventas por metodo</h3>
          <p class="text-sm text-slate-500">Distribucion por forma de pago</p>
        </div>
        <div class="p-4">
          <div
            v-if="summaryByMethod.length"
            class="divide-y divide-gray-50 rounded-xl border border-gray-100"
          >
            <article
              v-for="row in summaryByMethod"
              :key="row.code"
              class="flex items-center justify-between px-4 py-3"
            >
              <div>
                <p class="text-sm font-bold text-slate-800">
                  {{ row.label }}
                </p>
                <p class="text-xs text-slate-500">{{ row.count }} ventas</p>
              </div>
              <p class="text-sm font-bold text-emerald-600">
                {{ formatMoney(row.total) }}
              </p>
            </article>
          </div>
          <div
            v-else
            class="rounded-xl border-2 border-dashed border-gray-200 bg-slate-50 px-4 py-8 text-center text-sm text-slate-500"
          >
            Sin datos de ventas para reportar.
          </div>
        </div>
      </div>

      <div
        class="overflow-hidden rounded-2xl border border-gray-100 bg-white shadow-xs"
      >
        <div class="border-b border-gray-100 p-5">
          <h3 class="text-lg font-bold text-slate-800">Top productos</h3>
          <p class="text-sm text-slate-500">
            Productos con mayor facturacion
          </p>
        </div>
        <div class="p-4">
          <div
            v-if="summaryTopProducts.length"
            class="divide-y divide-gray-50 rounded-xl border border-gray-100"
          >
            <article
              v-for="product in summaryTopProducts"
              :key="product.name"
              class="flex items-center justify-between gap-3 px-4 py-3"
            >
              <div class="min-w-0">
                <p class="truncate text-sm font-bold text-slate-800">
                  {{ product.name }}
                </p>
                <p class="text-xs text-slate-500">
                  {{ product.qty.toFixed(2) }} unidades
                </p>
              </div>
              <p class="shrink-0 text-sm font-bold text-indigo-600">
                {{ formatMoney(product.total) }}
              </p>
            </article>
          </div>
          <div
            v-else
            class="rounded-xl border-2 border-dashed border-gray-200 bg-slate-50 px-4 py-8 text-center text-sm text-slate-500"
          >
            Aun no hay productos en el reporte.
          </div>
        </div>
      </div>
    </section>
  </div>
</template>
