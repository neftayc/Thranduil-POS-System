<script setup lang="ts">
import { productFilterOptions } from "~/composables/sales/productSearch";

const {
  query,
  activeProductFilter,
  activeProductIndex,
  searchInputRef,
  productListRef,
  visibleProducts,
  hasProductSearch,
  handleSearchKeydown,
  clearSearch,
  addToCart,
} = useSalesPosContext();
</script>

<template>
  <section class="flex min-h-0 flex-col gap-5">
    <div class="flex flex-wrap items-center gap-2">
      <button
        v-for="filter in productFilterOptions"
        :key="filter.key"
        class="rounded-xl px-4 py-2 text-sm font-bold shadow-xs transition-all"
        :class="
          activeProductFilter === filter.key
            ? 'bg-slate-800 text-white shadow-md'
            : 'border border-gray-200 bg-white text-slate-600 hover:bg-gray-50'
        "
        @click="activeProductFilter = filter.key"
      >
        {{ filter.label }}
      </button>
    </div>

    <div
      class="w-full max-w-4xl rounded-2xl border bg-white/95 p-4 shadow-xs backdrop-blur-xs transition-all"
      :class="
        hasProductSearch
          ? 'border-indigo-200 shadow-lg shadow-indigo-500/10'
          : 'border-gray-200'
      "
    >
      <div class="relative">
        <svg
          xmlns="http://www.w3.org/2000/svg"
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
          class="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400"
        >
          <circle cx="11" cy="11" r="8" />
          <path d="m21 21-4.3-4.3" />
        </svg>
        <input
          ref="searchInputRef"
          v-model="query"
          class="h-14 w-full rounded-xl border border-gray-200 bg-white pl-12 pr-12 text-xl font-semibold text-slate-700 outline-hidden transition-all placeholder:text-slate-400 focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/15"
          type="text"
          autocomplete="off"
          placeholder="Buscar producto por nombre o SKU..."
          @keydown="handleSearchKeydown"
        />
        <button
          v-if="query"
          class="absolute right-3 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-slate-400 transition-all hover:bg-slate-100 hover:text-slate-700"
          @click="clearSearch"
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
            <path d="M18 6 6 18" />
            <path d="m6 6 12 12" />
          </svg>
        </button>
      </div>
    </div>

    <div
      ref="productListRef"
      class="grid min-h-0 flex-1 auto-rows-max content-start grid-cols-2 gap-4 overflow-y-auto pr-2 md:grid-cols-3 xl:grid-cols-4"
    >
      <button
        v-for="(product, idx) in visibleProducts"
        :key="product.id"
        type="button"
        class="group self-start rounded-2xl border bg-white p-4 text-left shadow-xs transition-all"
        :class="
          Number(product.stock_on_hand || 0) <= 0
            ? 'cursor-not-allowed border-gray-200 opacity-60'
            : idx === activeProductIndex
              ? 'border-indigo-200 ring-2 ring-indigo-500/20 hover:-translate-y-1 hover:shadow-lg'
              : 'border-gray-100 hover:-translate-y-1 hover:border-indigo-100 hover:shadow-lg'
        "
        :data-pos-product="idx"
        :disabled="Number(product.stock_on_hand || 0) <= 0"
        @click="addToCart(product)"
      >
        <div
          class="mb-3 flex h-24 items-center justify-center rounded-xl bg-slate-100 text-3xl transition-transform group-hover:scale-105"
        >
          {{ ["📒", "🎒", "✏️", "🎨", "✂️", "🖊️", "📏", "🧴"][idx % 8] }}
        </div>
        <p
          class="line-clamp-2 min-h-[48px] text-sm font-bold text-slate-800"
        >
          {{ product.name }}
        </p>
        <p class="mt-1 text-3xl leading-none text-indigo-600">
          {{ formatMoney(product.sale_price) }}
        </p>
      </button>

      <div
        v-if="!visibleProducts.length"
        class="col-span-full rounded-2xl border-2 border-dashed border-gray-200 bg-white px-4 py-12 text-center text-sm font-medium text-slate-500"
      >
        No se encontraron productos.
      </div>
    </div>
  </section>
</template>
