<script setup lang="ts">
const {
  canManage,
  suppliers,
  message,
  loading,
  showRegisterModal,
  supplierId,
  invoiceNo,
  items,
  total,
  addLine,
  submitPurchase,
  closeRegisterModal,
} = usePurchasesContext();
</script>

<template>
  <Teleport to="body">
    <div
      v-if="showRegisterModal"
      class="fixed inset-0 z-1000 flex items-center justify-center p-4"
    >
      <button
        class="absolute inset-0 bg-slate-900/55 backdrop-blur-xs"
        aria-label="Cerrar modal"
        @click="closeRegisterModal"
      />

      <section class="relative max-h-[92vh] w-full max-w-6xl overflow-y-auto rounded-2xl border border-gray-200 bg-white p-6 shadow-2xl sm:p-7">
      <div class="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 class="ui-heading text-2xl">Registrar Compra</h2>
          <p class="ui-subtitle">
            Ingresa los productos adquiridos para actualizar el stock e
            inventario.
          </p>
        </div>
        <div class="text-left sm:text-right">
          <div class="text-sm font-bold uppercase tracking-wider text-slate-400">
            Total Estimado
          </div>
          <div class="text-2xl font-bold text-indigo-600 sm:text-3xl">
            {{ formatMoney(total) }}
          </div>
        </div>
      </div>

      <div class="mt-8 grid gap-6 sm:grid-cols-2">
        <div class="space-y-2">
          <label class="ui-label">Proveedor</label>
          <div class="relative">
            <select v-model="supplierId" class="ui-select w-full pl-4">
              <option :value="null">Sin proveedor (Varios)</option>
              <option
                v-for="supplier in suppliers"
                :key="supplier.id"
                :value="supplier.id"
              >
                {{ supplier.name }}
              </option>
            </select>
          </div>
        </div>

        <div class="space-y-2">
          <label class="ui-label">N° Factura / Guía</label>
          <input
            v-model="invoiceNo"
            type="text"
            class="ui-input"
            placeholder="Ej: F001-00045"
          />
        </div>
      </div>

      <div class="ui-table-wrap mt-8">
        <table class="ui-table">
          <thead>
            <tr>
              <th class="w-1/3">Producto</th>
              <th class="w-32">Cantidad</th>
              <th class="w-36">Unidad</th>
              <th class="w-32">Costo Un.</th>
              <th class="w-32 text-right">Total</th>
              <th class="w-20 text-center">x</th>
            </tr>
          </thead>
          <tbody>
            <PurchasesPurchaseLineRow v-for="(_, index) in items" :key="index" :index="index" />
          </tbody>
        </table>
      </div>

      <div class="mt-4 flex justify-center">
        <button class="ui-btn-secondary px-4 py-2" @click="addLine">
          <UIcon name="i-lucide-circle-plus" class="size-4" />
          Agregar línea
        </button>
      </div>

      <div
        class="mt-6 flex flex-col sm:flex-row items-center justify-end gap-4 border-t border-slate-200 pt-6"
      >
        <div
          v-if="message"
          class="flex-1"
          :class="message.toLowerCase().includes('no se') ? 'ui-alert-error' : 'ui-alert'"
        >
          {{ message }}
        </div>
        <button class="ui-btn-secondary w-full sm:w-auto" :disabled="loading" @click="closeRegisterModal">
          Cancelar
        </button>
        <button v-if="canManage" class="ui-btn w-full min-w-0 sm:w-auto sm:min-w-[200px]" :disabled="loading" @click="submitPurchase">
          <span v-if="loading" class="flex items-center gap-2">
            <UIcon name="i-lucide-loader-circle" class="h-4 w-4 animate-spin text-white" />
            Procesando...
          </span>
          <span v-else>Confirmar Compra</span>
        </button>
      </div>
      </section>
    </div>
  </Teleport>
</template>
