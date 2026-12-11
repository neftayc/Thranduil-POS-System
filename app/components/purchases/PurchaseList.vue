<script setup lang="ts">
const { canManage, message, history, openRegisterModal, openDetails } = usePurchasesContext();
</script>

<template>
  <section class="ui-card">
    <div class="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <h2 class="ui-heading">Historial de Compras</h2>
        <p class="ui-subtitle">Registro de movimientos y facturación</p>
      </div>
      <div class="flex items-center gap-2">
        <div class="ui-meta-chip w-fit">
          Últimos 50 registros
        </div>
        <button v-if="canManage" class="ui-btn" @click="openRegisterModal">Nueva compra</button>
      </div>
    </div>

    <div
      v-if="message"
      class="mb-4"
      :class="message.toLowerCase().includes('no se') || message.toLowerCase().includes('error') ? 'ui-alert-error' : 'ui-alert'"
    >
      {{ message }}
    </div>

    <div class="ui-table-wrap">
      <table class="ui-table">
        <thead>
          <tr>
            <th>Fecha</th>
            <th>Proveedor</th>
            <th>Documento</th>
            <th>Items</th>
            <th class="text-right">Total</th>
            <th class="text-center">Detalles</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in history" :key="row.id" class="group">
            <td class="font-medium text-slate-700">
              {{
                formatDateTime(row.created_at, {
                  locale: "es-ES",
                  fields: { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" },
                })
              }}
            </td>
            <td>
              <div class="flex items-center gap-2">
                <div
                  class="h-6 w-6 rounded-full bg-indigo-100 flex items-center justify-center text-[10px] font-bold text-indigo-700 border border-indigo-200"
                >
                  {{ (row.suppliers?.name || "V")[0].toUpperCase() }}
                </div>
                <span class="text-slate-600">{{
                  row.suppliers?.name || "Varios / Sin nombre"
                }}</span>
              </div>
            </td>
            <td>
              <span
                v-if="row.invoice_no"
                class="inline-flex items-center gap-1 rounded-sm bg-slate-100 px-2 py-1 font-mono text-xs text-slate-600 border border-slate-200"
              >
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  width="12"
                  height="12"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                >
                  <path
                    d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"
                  />
                  <polyline points="14 2 14 8 20 8" />
                  <line x1="16" x2="8" y1="13" y2="13" />
                  <line x1="16" x2="8" y1="17" y2="17" />
                  <polyline points="10 9 9 9 8 9" />
                </svg>
                {{ row.invoice_no }}
              </span>
              <span v-else class="text-slate-600 text-xs italic">S/N</span>
            </td>
            <td>
              <span
                class="rounded-full bg-white px-2.5 py-0.5 text-xs text-slate-500 font-medium border border-slate-200"
              >
                {{ row.purchase_items?.length || 0 }} productos
              </span>
            </td>
            <td class="text-right font-display font-bold text-emerald-600">
              {{ formatMoney(Number(row.total_cost || 0)) }}
            </td>
            <td class="text-center">
              <button
                class="ui-btn-secondary h-8 w-8 p-0! rounded-full hover:bg-indigo-100 hover:text-indigo-700 hover:border-indigo-300 transition-all active:scale-95"
                @click="openDetails(row)"
                title="Ver detalles"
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
                  <circle cx="12" cy="12" r="1" />
                  <circle cx="12" cy="5" r="1" />
                  <circle cx="12" cy="19" r="1" />
                </svg>
              </button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <p v-if="!history.length" class="ui-empty-state mt-8">
      No hay registros de compras recientes.
    </p>
  </section>
</template>
