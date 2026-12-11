<script setup lang="ts">
import { rowsToProducts, selectBestSheetRows } from "~/composables/products/excelImport";
import { isErrorMessage } from "~/composables/products/model";
import { upsertCatalogProduct } from "~/composables/products/productForm";

const open = defineModel<boolean>("open", { required: true });
const { loading, unitOptions, loadProducts } = useProductsContext();
const importMessage = ref("");

watch(open, (value) => {
  if (value) importMessage.value = "";
});

const close = () => {
  open.value = false;
};

const importFromExcel = async (event: Event) => {
  importMessage.value = "";
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) return;

  loading.value = true;
  try {
    // Loaded only when importing, so the page does not ship the spreadsheet library.
    const XLSX = await import("xlsx");
    const buffer = await file.arrayBuffer();
    const workbook = XLSX.read(buffer, { type: "array" });
    const selected = selectBestSheetRows(XLSX, workbook);
    const rows = selected.rows;

    if (!rows.length || selected.score < 0) {
      importMessage.value = "No se encontró una hoja válida para importar.";
      return;
    }

    const normalized = rowsToProducts(rows, unitOptions.value);

    if (!normalized.length) {
      importMessage.value = "No se encontraron filas válidas.";
      return;
    }

    const batchSize = 30;
    for (let i = 0; i < normalized.length; i += batchSize) {
      const batch = normalized.slice(i, i + batchSize);
      await Promise.all(batch.map((row) => upsertCatalogProduct(row)));
    }

    importMessage.value = `Importados ${normalized.length} productos desde "${selected.sheetName}".`;
    await loadProducts();
  } catch (err: any) {
    importMessage.value = err?.message || "Error al importar.";
  } finally {
    loading.value = false;
    input.value = "";
  }
};
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open"
      class="fixed inset-0 z-1000 flex items-center justify-center p-4"
    >
      <button
        class="absolute inset-0 bg-slate-900/55 backdrop-blur-xs"
        aria-label="Cerrar modal de importación"
        @click="close"
      />

      <section
        class="relative w-full max-w-2xl rounded-2xl border border-gray-200 bg-white p-6 shadow-2xl sm:p-7"
      >
        <div class="flex items-start justify-between gap-3">
          <div>
            <h2 class="ui-heading">Importar desde Excel</h2>
            <p class="ui-subtitle">
              Soporta columnas como código, nombre, marca, tipo, unidad, costo
              y precio de venta.
            </p>
          </div>
          <button class="ui-btn-secondary px-3 py-2" @click="close">
            Cerrar
          </button>
        </div>

        <div
          class="mt-5 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4"
        >
          <label class="ui-label">Archivo .xlsx / .xls</label>
          <input
            class="ui-input"
            type="file"
            accept=".xlsx,.xls"
            @change="importFromExcel"
          />
          <p class="mt-2 text-xs text-slate-400">
            El sistema ignora etiquetas "nuevo" en SKU y genera código
            automático cuando falta.
          </p>
        </div>

        <div
          v-if="importMessage"
          class="mt-4"
          :class="isErrorMessage(importMessage, ['error', 'no se']) ? 'ui-alert-error' : 'ui-alert'"
        >
          {{ importMessage }}
        </div>
      </section>
    </div>
  </Teleport>
</template>
