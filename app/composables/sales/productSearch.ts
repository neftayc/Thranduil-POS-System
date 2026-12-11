import { computed, ref, type Ref } from "vue";

import type { SalesTab } from "./model";
import type { SaleCart } from "./useSaleCart";

export type ProductFilterKey =
  | "todo"
  | "cuadernos"
  | "papel"
  | "lapices"
  | "arte"
  | "regalos";

export const productFilterOptions: Array<{ key: ProductFilterKey; label: string }> = [
  { key: "todo", label: "Todo" },
  { key: "cuadernos", label: "Cuadernos" },
  { key: "papel", label: "Papel" },
  { key: "lapices", label: "Lapices" },
  { key: "arte", label: "Arte" },
  { key: "regalos", label: "Regalos" },
];

const MAX_PRODUCT_RESULTS = 60;

const filterKeywordMap: Record<ProductFilterKey, string[]> = {
  todo: [],
  cuadernos: [
    "cuaderno",
    "cuadernos",
    "libreta",
    "anillado",
    "reglon",
    "rayado",
    "hojas",
  ],
  papel: [
    "papel",
    "bond",
    "opalina",
    "cartulina",
    "lustre",
    "fotografico",
    "couche",
    "kraft",
    "etiqueta",
    "resma",
  ],
  lapices: [
    "lapiz",
    "lapices",
    "lapicero",
    "boligrafo",
    "marcador",
    "plumon",
    "resaltador",
    "portaminas",
  ],
  arte: [
    "arte",
    "dibujo",
    "acuarela",
    "tempera",
    "pintura",
    "pincel",
    "paleta",
    "plastilina",
    "crayon",
  ],
  regalos: [
    "regalo",
    "mochila",
    "cartuchera",
    "adorno",
    "peluche",
    "sorpresa",
    "juguete",
    "capibara",
  ],
};

const matchesProductFilter = (product: any, filterKey: ProductFilterKey) => {
  if (filterKey === "todo") return true;

  const name = normalizeSearchText(product?.name);
  const sku = normalizeSearchText(product?.sku);
  const brand = normalizeSearchText(product?.brand);
  const type = normalizeSearchText(product?.category_name || product?.product_type);
  const haystack = `${name} ${sku} ${brand} ${type}`;

  return filterKeywordMap[filterKey].some((keyword) =>
    haystack.includes(keyword),
  );
};

const scoreProductMatch = (product: any, term: string) => {
  const name = String(product?.name || "").toLowerCase();
  const sku = String(product?.sku || "").toLowerCase();
  const rawTerm = term.trim().toLowerCase();

  // 1. Exact SKU match (highest priority).
  if (sku === rawTerm) return 1000;

  // 2. SKU prefix (high priority).
  if (sku.startsWith(rawTerm)) return 800;

  // 3. Word search: "cuaderno 100" finds "cuaderno layconsa 100 hojas".
  const tokens = rawTerm.split(/\s+/).filter((t) => t.length > 0);
  if (tokens.length === 0) return 0;

  const haystack = `${name} ${sku}`;
  let score = 0;
  let matchesAll = true;

  for (const token of tokens) {
    if (!haystack.includes(token)) {
      matchesAll = false;
      break;
    }
    // Bonus for a token at the start of a word or of the name.
    if (name.startsWith(token)) score += 50;
    if (haystack.includes(` ${token}`) || haystack.startsWith(token)) {
      score += 20;
    }
    score += 10;
  }

  if (!matchesAll) return 0;

  return score;
};

type SearchDeps = {
  products: Ref<any[]>;
  activeTab: Ref<SalesTab>;
  addToCart: SaleCart["addToCart"];
};

// Product search of the POS: filters, results, keyboard navigation and barcode (exact SKU) entry.
export const useProductSearch = ({ products, activeTab, addToCart }: SearchDeps) => {
  const query = ref("");
  const activeProductFilter = ref<ProductFilterKey>("todo");
  const activeProductIndex = ref(0);
  const searchInputRef = ref<HTMLInputElement | null>(null);
  const productListRef = ref<HTMLElement | null>(null);

  const filteredProducts = computed(() => {
    const term = query.value.toLowerCase().trim();
    if (!term) return [];

    return products.value
      .filter((product) =>
        matchesProductFilter(product, activeProductFilter.value),
      )
      .map((product) => ({ product, score: scoreProductMatch(product, term) }))
      .filter((row) => row.score > 0)
      .sort((a, b) => {
        if (b.score !== a.score) return b.score - a.score;
        return String(a.product?.name || "").localeCompare(
          String(b.product?.name || ""),
          "es",
        );
      })
      .slice(0, MAX_PRODUCT_RESULTS)
      .map((row) => row.product);
  });

  const defaultProducts = computed(() => {
    const list = products.value.filter((product) =>
      matchesProductFilter(product, activeProductFilter.value),
    );
    list.sort((a, b) => {
      const stockDiff =
        toNumber(b?.stock_on_hand, 0) - toNumber(a?.stock_on_hand, 0);
      if (stockDiff !== 0) return stockDiff;
      return String(a?.name || "").localeCompare(String(b?.name || ""), "es");
    });
    return list.slice(0, 40);
  });

  const visibleProducts = computed(() => {
    const term = query.value.trim();
    if (term) return filteredProducts.value;
    return defaultProducts.value;
  });

  const hasProductSearch = computed(() => query.value.trim().length > 0);

  const focusProductSearch = () => {
    if (!process.client) return;
    requestAnimationFrame(() => {
      searchInputRef.value?.focus();
      searchInputRef.value?.select();
    });
  };

  const scrollActiveProductIntoView = () => {
    if (!process.client) return;
    requestAnimationFrame(() => {
      const container = productListRef.value;
      if (!container) return;
      const el = container.querySelector<HTMLElement>(
        `[data-pos-product=\"${activeProductIndex.value}\"]`,
      );
      el?.scrollIntoView({ block: "nearest" });
    });
  };

  const findProductBySku = (raw: string) => {
    const term = String(raw || "")
      .trim()
      .toLowerCase();
    if (!term) return null;
    return (
      products.value.find(
        (product) =>
          String(product?.sku || "")
            .trim()
            .toLowerCase() === term,
      ) || null
    );
  };

  const handleSearchKeydown = (event: KeyboardEvent) => {
    if (activeTab.value !== "pos") return;

    const list = visibleProducts.value;
    if (event.key === "ArrowDown") {
      if (!list.length) return;
      event.preventDefault();
      activeProductIndex.value = Math.min(
        activeProductIndex.value + 1,
        list.length - 1,
      );
      scrollActiveProductIntoView();
      return;
    }

    if (event.key === "ArrowUp") {
      if (!list.length) return;
      event.preventDefault();
      activeProductIndex.value = Math.max(activeProductIndex.value - 1, 0);
      scrollActiveProductIntoView();
      return;
    }

    if (event.key === "Enter") {
      const term = query.value.trim();
      if (!term) return;
      event.preventDefault();

      const exact = findProductBySku(term);
      if (exact) {
        addToCart(exact);
        return;
      }

      const selected = list[activeProductIndex.value] || list[0];
      if (selected) addToCart(selected);
      return;
    }

    if (event.key === "Escape") {
      if (!query.value.trim()) return;
      event.preventDefault();
      query.value = "";
      activeProductIndex.value = 0;
    }
  };

  const clearSearch = () => {
    query.value = "";
    focusProductSearch();
  };

  return {
    query,
    activeProductFilter,
    activeProductIndex,
    searchInputRef,
    productListRef,
    visibleProducts,
    hasProductSearch,
    focusProductSearch,
    handleSearchKeydown,
    clearSearch,
  };
};
