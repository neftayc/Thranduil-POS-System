<script setup lang="ts">
const {
  confirmingSale,
  confirmSale,
  cart,
  total,
  paymentMethod,
  paymentMethods,
  customerId,
  customerNameById,
  loading,
} = useSalesPosContext();

const units = computed(() => cart.value.reduce((sum, item) => sum + Number(item.qty || 0), 0));
const close = () => {
  if (!loading.value) confirmingSale.value = false;
};

// Enter confirms. Focus waits a frame because the toaster also listens to F8 and takes the focus.
const submitButton = useTemplateRef<HTMLButtonElement>("submitButton");
watch(confirmingSale, (open) => {
  if (open) requestAnimationFrame(() => submitButton.value?.focus());
});
</script>

<template>
  <Teleport to="body">
    <div
      v-if="confirmingSale"
      class="fixed inset-0 z-1000 flex items-center justify-center p-4"
      @keydown.esc="close"
    >
      <div class="absolute inset-0 bg-slate-900/55 backdrop-blur-md" @click="close"></div>
      <form
        class="relative w-full max-w-md space-y-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl"
        @submit.prevent="confirmSale"
      >
        <div>
          <h3 class="text-lg font-bold text-slate-800">Confirmar cobro</h3>
          <p class="mt-1 text-sm text-slate-500">
            {{ cart.length }} {{ cart.length === 1 ? "producto" : "productos" }} · {{ units }} unidades ·
            {{ customerId ? customerNameById(customerId) : "Cliente general" }}
          </p>
        </div>

        <div class="flex items-center justify-between rounded-xl bg-slate-50 px-4 py-3">
          <span class="text-sm font-bold text-slate-500">Total a cobrar</span>
          <span class="text-3xl font-black text-slate-900">{{ formatMoney(total) }}</span>
        </div>

        <label class="block space-y-1">
          <span class="text-xs font-bold uppercase tracking-wide text-slate-500">Forma de pago</span>
          <select v-model="paymentMethod" class="ui-select w-full">
            <option v-for="method in paymentMethods" :key="method.code" :value="method.code">
              {{ method.label }}
            </option>
          </select>
        </label>

        <div class="flex gap-3">
          <button
            type="button"
            class="flex-1 rounded-xl border border-gray-200 px-4 py-3 font-bold text-slate-700 hover:bg-slate-50"
            @click="close"
          >
            Volver
          </button>
          <button
            ref="submitButton"
            type="submit"
            class="flex-1 rounded-xl bg-indigo-600 px-4 py-3 font-bold text-white hover:bg-indigo-700 disabled:opacity-50"
            :disabled="loading"
          >
            {{ loading ? "Procesando..." : "Confirmar cobro" }}
          </button>
        </div>
      </form>
    </div>
  </Teleport>
</template>
