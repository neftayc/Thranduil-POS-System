<script setup lang="ts">
// Inventory page: the stock summary stays here; the count session, the count rows and the mobile apply bar live in components/inventory (F9-T11).
const { summary, loadInventory } = provideInventoryCount()

onMounted(async () => {
  await loadInventory()
})
</script>

<template>
  <div class="space-y-6 pb-28 xl:pb-0">
    <section class="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
      <article class="ui-card">
        <p class="text-xs font-semibold uppercase tracking-wide text-slate-400">Stock total</p>
        <p class="mt-3 text-2xl font-display sm:text-3xl">{{ summary.stockUnits }}</p>
        <p class="mt-1 text-sm text-slate-400">Unidades vendibles en sistema</p>
      </article>

      <article class="ui-card">
        <p class="text-xs font-semibold uppercase tracking-wide text-slate-400">Inventario a costo</p>
        <p class="mt-3 text-2xl font-display text-indigo-600 sm:text-3xl">{{ formatMoney(summary.stockValue) }}</p>
        <p class="mt-1 text-sm text-slate-400">Valor valorizado con costo promedio</p>
      </article>

      <article class="ui-card">
        <p class="text-xs font-semibold uppercase tracking-wide text-slate-400">Stock bajo</p>
        <p class="mt-3 text-2xl font-display text-rose-500 sm:text-3xl">{{ summary.lowStock }}</p>
        <p class="mt-1 text-sm text-slate-400">Productos bajo mínimo</p>
      </article>

      <article class="ui-card">
        <p class="text-xs font-semibold uppercase tracking-wide text-slate-400">Cambios pendientes</p>
        <p class="mt-3 text-2xl font-display sm:text-3xl">{{ summary.changedRows }}</p>
        <p class="mt-1 text-sm text-slate-400">Filas por ajustar</p>
      </article>
    </section>

    <InventoryCountSessionHeader />
    <InventoryCountTable />
    <InventoryApplyAdjustmentsBar />
  </div>
</template>
