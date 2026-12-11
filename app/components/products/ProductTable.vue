<script setup lang="ts">
import {
  fifoCostDisplay,
  fifoStockHint,
  formatStockQty,
  marginPct,
  productCategoryLabel,
} from "~/composables/products/model";

const {
  canManage,
  loading,
  filteredProducts,
  page,
  pageSize,
  unitLabel,
  missingUnitsLabel,
  inlinePriceSavingId,
  saveInlineBasePrice,
  editProduct,
} = useProductsContext();

const columns = [
  { id: "sku", header: "Código" },
  { id: "name", header: "Producto" },
  { id: "brand", header: "Marca" },
  { id: "unit", header: "Unidad base" },
  { id: "avg_cost", header: "Costo prom. (Compra)" },
  { id: "last_cost", header: "Último costo" },
  { id: "fifo_cost", header: "Costo real FIFO" },
  { id: "sale_price", header: "Precio base venta" },
  { id: "stock", header: "Stock actual" },
  { id: "status", header: "Estado" },
  { id: "action", header: "Acción" },
];

const pageRows = computed(() =>
  filteredProducts.value.slice((page.value - 1) * pageSize, page.value * pageSize),
);
</script>

<template>
  <div>
  <UTable
    :data="pageRows"
    :columns="columns"
    :get-row-id="(product: any) => String(product.id)"
    :watch-options="{ deep: false }"
    :ui="{
      root: 'ui-table-wrap mt-5',
      base: 'ui-table',
      separator: 'hidden',
      td: 'whitespace-normal',
    }"
  >
    <template #sku-cell="{ row }">{{ row.original.sku || "-" }}</template>
    <template #name-cell="{ row }">
      <p class="font-semibold text-slate-800">{{ row.original.name }}</p>
      <p class="text-xs text-slate-400">
        {{ productCategoryLabel(row.original) }}
      </p>
      <p
        v-if="row.original.needs_presentation_setup"
        class="mt-1 text-xs font-semibold text-amber-600"
      >
        Falta presentación:
        {{
          missingUnitsLabel(row.original.missing_purchase_units) ||
          "Revisar unidades de compra"
        }}
      </p>
    </template>
    <template #brand-cell="{ row }">{{ row.original.brand || "-" }}</template>
    <template #unit-cell="{ row }">{{ unitLabel(row.original.unit || "unidad") }}</template>
    <template #avg_cost-cell="{ row }">
      <span class="font-medium text-slate-700">{{
        formatMoney(Number(row.original.avg_cost || 0))
      }}</span>
    </template>
    <template #last_cost-cell="{ row }">
      <span class="font-medium text-slate-700">{{
        formatMoney(Number(row.original.last_purchase_cost || 0))
      }}</span>
    </template>
    <template #fifo_cost-cell="{ row }">
      <p class="font-medium text-slate-700">
        {{ formatMoney(fifoCostDisplay(row.original)) }}
      </p>
      <p v-if="fifoStockHint(row.original)" class="text-[11px] text-slate-500">
        {{ fifoStockHint(row.original) }}
      </p>
    </template>
    <template #sale_price-cell="{ row }">
      <div class="flex items-center gap-2">
        <input
          v-model.number="row.original.sale_price"
          class="ui-input h-9 w-28 px-2 py-1.5 text-sm"
          type="number"
          min="0"
          step="0.01"
          :disabled="!canManage || inlinePriceSavingId === row.original.id"
          @blur="canManage && saveInlineBasePrice(row.original)"
          @keydown.enter.prevent="canManage && saveInlineBasePrice(row.original)"
        />
      </div>
      <p
        v-if="inlinePriceSavingId === row.original.id"
        class="mt-1 text-[11px] text-slate-500"
      >
        Guardando...
      </p>
      <p
        v-else-if="Number(row.original.avg_cost || 0) > 0"
        class="mt-1 text-[11px] text-slate-500"
      >
        Margen:
        <span
          :class="marginPct(row.original) < 0 ? 'text-red-500' : 'text-emerald-600'"
          >{{ marginPct(row.original).toFixed(1) }}%</span
        >
      </p>
    </template>
    <template #stock-cell="{ row }">
      <span
        class="ui-pill"
        :class="
          Number(row.original.stock_on_hand || 0) <=
          Number(row.original.min_stock || 0)
            ? 'ui-pill-low'
            : ''
        "
      >
        {{ formatStockQty(row.original.stock_on_hand) }}
      </span>
    </template>
    <template #status-cell="{ row }">
      <span
        class="inline-flex rounded-full px-2.5 py-1 text-xs font-semibold"
        :class="
          row.original.active === false
            ? 'bg-slate-100 text-slate-600'
            : 'bg-emerald-100 text-emerald-500'
        "
      >
        {{ row.original.active === false ? "Inactivo" : "Activo" }}
      </span>
    </template>
    <template #action-cell="{ row }">
      <button
        v-if="canManage"
        class="ui-btn-secondary px-3 py-2"
        @click="editProduct(row.original)"
      >
        Editar
      </button>
    </template>
    <template #empty>
      <span v-if="!loading">
        No hay productos que coincidan con la búsqueda o los filtros.
      </span>
    </template>
  </UTable>

  <div v-if="filteredProducts.length > pageSize" class="flex justify-center px-6 py-4">
    <UPagination
      v-model:page="page"
      :total="filteredProducts.length"
      :items-per-page="pageSize"
    />
  </div>
  </div>
</template>
