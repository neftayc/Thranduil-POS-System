<script setup lang="ts">
// Brand variants of the item being edited: search inventory products and pick the ones linked as brands (F9-T7).
const {
  itemDescSearch,
  itemDescResults,
  itemSearchLoading,
  pendingProducts,
  searchItemProducts,
  addProductToItem,
  removePendingProduct,
} = useSchoolListsContext();
</script>

<template>
  <div>
    <!-- Product multi-select search -->
    <label class="ui-label">Buscar producto del inventario</label>

    <!-- ── Productos ya seleccionados (siempre visible) ────────── -->
    <div
      v-if="pendingProducts.length"
      class="mb-2 rounded-xl border border-indigo-200 bg-indigo-50 divide-y divide-indigo-100"
    >
      <div class="flex items-center justify-between px-4 py-2">
        <span
          class="text-xs font-bold uppercase tracking-wide text-indigo-600"
        >
          ✓ {{ pendingProducts.length }} seleccionado(s)
        </span>
        <span class="text-xs text-indigo-400"
          >El primero es la marca por defecto</span
        >
      </div>
      <label
        v-for="p in pendingProducts"
        :key="'sel-' + p.id"
        class="flex cursor-pointer items-center gap-3 px-4 py-2.5 transition hover:bg-indigo-100"
      >
        <input
          type="checkbox"
          class="h-4 w-4 rounded-sm border-indigo-300 text-indigo-600"
          checked
          @change="removePendingProduct(p.id)"
        />
        <div class="min-w-0 flex-1">
          <span
            class="block truncate text-sm font-semibold text-slate-800"
            >{{ p.name }}</span
          >
          <span v-if="p.brand" class="text-xs text-slate-400">{{
            p.brand
          }}</span>
        </div>
        <button
          type="button"
          class="shrink-0 text-xs text-red-400 hover:text-red-600"
          @click.prevent="removePendingProduct(p.id)"
        >
          ✕
        </button>
      </label>
    </div>

    <input
      v-model="itemDescSearch"
      type="text"
      class="ui-input"
      placeholder="Ej: cuaderno 100h, cuadrimax, lápiz 2B..."
      @input="searchItemProducts"
    />

    <!-- Multi-select list (stays open) -->
    <div
      v-if="itemDescResults.length || itemSearchLoading"
      class="mt-1 max-h-64 overflow-y-auto rounded-xl border border-gray-200 bg-white shadow-xs"
    >
      <div
        v-if="itemSearchLoading"
        class="flex items-center justify-center py-4"
      >
        <svg
          class="h-5 w-5 animate-spin text-indigo-400"
          fill="none"
          viewBox="0 0 24 24"
        >
          <circle
            class="opacity-25"
            cx="12"
            cy="12"
            r="10"
            stroke="currentColor"
            stroke-width="4"
          />
          <path
            class="opacity-75"
            fill="currentColor"
            d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"
          />
        </svg>
      </div>
      <label
        v-for="p in itemDescResults"
        :key="p.id"
        class="flex cursor-pointer items-center gap-3 px-4 py-2.5 transition hover:bg-indigo-50"
        :class="
          pendingProducts.find((pp) => pp.id === p.id)
            ? 'bg-indigo-50'
            : ''
        "
      >
        <input
          type="checkbox"
          class="h-4 w-4 rounded-sm border-slate-300 text-indigo-600"
          :checked="!!pendingProducts.find((pp) => pp.id === p.id)"
          @change="
            pendingProducts.find((pp) => pp.id === p.id)
              ? removePendingProduct(p.id)
              : addProductToItem(p)
          "
        />
        <div class="min-w-0 flex-1">
          <span
            class="block truncate text-sm font-semibold text-slate-800"
            >{{ p.name }}</span
          >
          <span v-if="p.brand" class="text-xs text-slate-400">{{
            p.brand
          }}</span>
        </div>
        <span class="shrink-0 text-xs font-bold text-emerald-600"
          >S/ {{ p.sale_price }}</span
        >
      </label>
    </div>

    <p
      v-if="!pendingProducts.length && itemDescResults.length"
      class="mt-1.5 text-xs text-slate-400"
    >
      Selecciona uno o más para vincular sus marcas automáticamente.
    </p>
  </div>
</template>
