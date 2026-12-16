<script setup lang="ts">
import { parseRouteTab } from "~/composables/sales/model";

// Sales page: tabs from `?view=`, global POS hotkeys and the shared state of its components (F9-T2).
const route = useRoute();
const {
  activeTab,
  message,
  loadData,
  loadCash,
  uploadLocalHeldSales,
  focusProductSearch,
  handlePosHotkeys,
} = provideSalesPos();

watch(
  () => route.query.view,
  (view) => {
    activeTab.value = parseRouteTab(view);
  },
);

onMounted(async () => {
  await Promise.all([loadData(), loadCash()]);
  await uploadLocalHeldSales().catch((err) => {
    message.value = err?.data?.statusMessage || "No se pudieron subir las ventas en espera de este equipo.";
  });
  activeTab.value = parseRouteTab(route.query.view);
  if (activeTab.value === "pos") {
    focusProductSearch();
  }
  if (process.client) {
    window.addEventListener("keydown", handlePosHotkeys);
  }
});

onBeforeUnmount(() => {
  if (process.client) {
    window.removeEventListener("keydown", handlePosHotkeys);
  }
});
</script>

<template>
  <div class="flex h-full min-h-0 flex-col">
    <div
      v-if="activeTab === 'pos'"
      class="grid min-h-0 flex-1 grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_420px]"
    >
      <SalesProductSearchPanel />
      <SalesCartPanel />
    </div>
    <SalesHistoryView v-if="activeTab === 'history'" />
    <SalesCheckoutView v-if="activeTab === 'checkout'" />
    <SalesReportsView v-if="activeTab === 'reports'" />
    <SalesSaleDetailModal />
    <SalesConfirmSaleModal />
  </div>
</template>
