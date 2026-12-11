<script setup lang="ts">
import { isErrorMessage } from "~/composables/products/model";

// Products page: header, search and filters; the list, form and import live in components/products (F9-T5).
const {
  canManage,
  message,
  searchInput,
  productFilters,
  hasActiveFilters,
  resetFilters,
  categoryFilterOptions,
  filteredProducts,
  productSummary,
  openCreateForm,
  loadProducts,
} = provideProducts();
const showImportModal = ref(false);

onMounted(loadProducts);
</script>

<template>
  <div class="space-y-6">
    <section
      class="rounded-xl border border-slate-200 bg-white shadow-xs overflow-hidden"
    >
      <!-- Header -->
      <div
        class="p-6 border-b border-slate-100 flex flex-col lg:flex-row justify-between lg:items-center gap-4"
      >
        <div>
          <h2 class="text-xl font-black text-slate-800 tracking-tight">
            Listado de productos
          </h2>
          <div class="mt-2 flex flex-wrap gap-2">
            <span
              class="inline-flex items-center rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-600"
            >
              Total: {{ productSummary.total }}
            </span>
            <span
              class="inline-flex items-center rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-700"
            >
              Activos: {{ productSummary.active }}
            </span>
            <span
              class="inline-flex items-center rounded-full bg-rose-100 px-2.5 py-0.5 text-xs font-semibold text-rose-700"
            >
              Stock bajo: {{ productSummary.low }}
            </span>
          </div>
        </div>

        <div class="flex items-center gap-3 w-full lg:w-auto">
          <button
            v-if="canManage"
            class="ui-btn-secondary flex-1 lg:flex-none justify-center"
            @click="showImportModal = true"
          >
            <UIcon name="i-lucide-upload" class="mr-1.5 inline-block h-4 w-4 text-slate-500" />
            Importar
          </button>
          <button
            v-if="canManage"
            class="ui-btn flex-1 lg:flex-none justify-center bg-indigo-600 hover:bg-indigo-700 text-white"
            @click="openCreateForm"
          >
            <UIcon name="i-lucide-plus" class="mr-1.5 inline-block h-4 w-4" />
            Añadir producto
          </button>
        </div>
      </div>

      <!-- Filters Section -->
      <div class="bg-slate-50 p-4 space-y-4">
        <!-- Search and Status row -->
        <div class="flex flex-col sm:flex-row gap-3">
          <div class="relative flex-1">
            <div
              class="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none"
            >
              <UIcon name="i-lucide-search" class="h-5 w-5 text-slate-400" />
            </div>
            <input
              v-model="searchInput"
              type="text"
              class="ui-input w-full pl-10"
              placeholder="Buscar por nombre, SKU, marca o categoría..."
            />
          </div>
          <div class="w-full sm:w-48 shrink-0">
            <select v-model="productFilters.status" class="ui-select w-full">
              <option value="all">Status: Todos</option>
              <option value="active">Solo Activos</option>
              <option value="inactive">Solo Inactivos</option>
            </select>
          </div>
          <div class="w-full sm:w-56 shrink-0">
            <select v-model="productFilters.category" class="ui-select w-full">
              <option value="all">Categoría: Todas</option>
              <option
                v-for="option in categoryFilterOptions"
                :key="`filter-category-${option.key}`"
                :value="option.key"
              >
                {{ option.label }} ({{ option.count }})
              </option>
            </select>
          </div>
        </div>

        <!-- Filter Chips -->
        <div class="flex flex-wrap items-center gap-2">
          <span
            class="text-xs font-semibold text-slate-400 uppercase tracking-wider mr-1"
            >Filtros:</span
          >

          <button
            @click="productFilters.stockZero = !productFilters.stockZero"
            class="inline-flex items-center px-3 py-1.5 rounded-full text-xs font-medium border transition-colors cursor-pointer"
            :class="
              productFilters.stockZero
                ? 'bg-indigo-50 border-indigo-200 text-indigo-700 shadow-xs'
                : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
            "
          >
            <span v-if="productFilters.stockZero" class="mr-1 text-indigo-500"
              >✓</span
            >
            Stock 0
          </button>

          <button
            @click="productFilters.latestWeek = !productFilters.latestWeek"
            class="inline-flex items-center px-3 py-1.5 rounded-full text-xs font-medium border transition-colors cursor-pointer"
            :class="
              productFilters.latestWeek
                ? 'bg-indigo-50 border-indigo-200 text-indigo-700 shadow-xs'
                : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
            "
          >
            <span v-if="productFilters.latestWeek" class="mr-1 text-indigo-500"
              >✓</span
            >
            Últimos 7 días
          </button>

          <button
            @click="
              productFilters.missingPresentation =
                !productFilters.missingPresentation
            "
            class="inline-flex items-center px-3 py-1.5 rounded-full text-xs font-medium border transition-colors cursor-pointer"
            :class="
              productFilters.missingPresentation
                ? 'bg-indigo-50 border-indigo-200 text-indigo-700 shadow-xs'
                : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
            "
          >
            <span
              v-if="productFilters.missingPresentation"
              class="mr-1 text-indigo-500"
              >✓</span
            >
            Falta empaque
          </button>

          <button
            @click="
              productFilters.salePriceZero = !productFilters.salePriceZero
            "
            class="inline-flex items-center px-3 py-1.5 rounded-full text-xs font-medium border transition-colors cursor-pointer"
            :class="
              productFilters.salePriceZero
                ? 'bg-rose-50 border-rose-200 text-rose-700 shadow-xs'
                : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
            "
          >
            <span v-if="productFilters.salePriceZero" class="mr-1 text-rose-500"
              >✓</span
            >
            Precio venta 0
          </button>

          <button
            @click="
              productFilters.fifoWithStock = !productFilters.fifoWithStock
            "
            class="inline-flex items-center px-3 py-1.5 rounded-full text-xs font-medium border transition-colors cursor-pointer"
            :class="
              productFilters.fifoWithStock
                ? 'bg-amber-50 border-amber-200 text-amber-700 shadow-xs'
                : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
            "
          >
            <span
              v-if="productFilters.fifoWithStock"
              class="mr-1 text-amber-500"
              >✓</span
            >
            FIFO pendiente
          </button>

          <div class="flex-1"></div>

          <button
            v-if="hasActiveFilters"
            @click="resetFilters"
            class="inline-flex items-center px-2 py-1.5 text-xs font-bold text-slate-400 hover:text-slate-600 transition-colors"
          >
            Limpiar filtros
            <UIcon name="i-lucide-x" class="ml-1 h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div
        class="px-6 py-3 flex justify-between items-center bg-white border-b border-slate-100"
      >
        <span class="text-sm font-semibold text-slate-500"
          >Mostrando {{ filteredProducts.length }} resultados</span
        >
      </div>

      <div
        v-if="message"
        class="m-6"
        :class="isErrorMessage(message, ['no se pudo', 'error']) ? 'ui-alert-error' : 'ui-alert'"
      >
        {{ message }}
      </div>

      <ProductsProductTable />
    </section>

    <ProductsProductForm />
    <ProductsExcelImportDialog v-model:open="showImportModal" />
  </div>
</template>
