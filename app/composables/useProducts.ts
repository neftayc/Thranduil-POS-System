import { computed, inject, provide, reactive, ref, watch, type InjectionKey } from "vue";
import { refDebounced } from "@vueuse/core";

import {
  DEFAULT_UNITS,
  hasFifoPending,
  hasMissingPresentation,
  isLatestWeekProduct,
  normalizeKey,
  normalizeSalePrice,
  normalizeUnitCode,
  productCategoryLabel,
  resolveUnitCode as resolveUnitCodeIn,
  type CategoryOption,
  type ProductFilters,
  type UnitOption,
} from "./products/model";
import { upsertCatalogProduct, useProductForm } from "./products/productForm";
import { matchesTokensAndFuzzy } from "~/utils/productSearch";

// State of the products screen (list, filters, inline price, form and import), shared with its components (F9-T5).
export const useProducts = () => {
  const { canManage } = useSessionRole();
  const products = ref<any[]>([]);
  const unitCatalog = ref<UnitOption[]>([]);
  const categoryCatalog = ref<CategoryOption[]>([]);
  const loading = ref(false);
  const message = ref("");
  const inlinePriceSavingId = ref("");
  const inlinePriceOriginal = ref<Record<string, number>>({});

  const searchInput = ref("");
  const search = refDebounced(searchInput, 200);
  const productFilters = reactive<ProductFilters>({
    stockZero: false,
    latestWeek: false,
    missingPresentation: false,
    salePriceZero: false,
    status: "all",
    category: "all",
    fifoWithStock: false,
  });

  const productSummary = computed(() => {
    const total = products.value.length;
    const active = products.value.filter((item) => item.active !== false).length;
    const low = products.value.filter(
      (item) => Number(item.stock_on_hand || 0) <= Number(item.min_stock || 0),
    ).length;

    return { total, active, low };
  });

  const unitOptions = computed(() => {
    if (unitCatalog.value.length) return unitCatalog.value;
    return DEFAULT_UNITS;
  });

  const resolveUnitCode = (raw: any) => resolveUnitCodeIn(unitOptions.value, raw);

  const unitLabel = (code: string) => {
    const normalized = normalizeUnitCode(code);
    const found = unitOptions.value.find((item) => item.code === normalized);
    return found?.label || normalized || "Unidad";
  };

  const missingUnitsLabel = (raw: any) => {
    const units = Array.isArray(raw) ? raw : [];
    const labels = units
      .map((unit) => unitLabel(String(unit || "")))
      .filter((label) => Boolean(label));
    return labels.join(", ");
  };

  const loadProducts = async () => {
    loading.value = true;
    message.value = "";
    try {
      const data = await $fetch<{ units: any[]; categories: any[]; products: any[] }>(
        "/api/products/page",
      );

      unitCatalog.value = (data.units || []).length
        ? (data.units as any[])
        : [...DEFAULT_UNITS];
      categoryCatalog.value = (data.categories || []) as any[];
      products.value = (data.products || []).map((item) => ({
        ...item,
        sale_price: normalizeSalePrice(item.sale_price),
      }));
      inlinePriceOriginal.value = Object.fromEntries(
        products.value.map((item) => [
          item.id,
          normalizeSalePrice(item.sale_price),
        ]),
      );
    } catch (err: any) {
      message.value =
        err?.data?.statusMessage ||
        err?.message ||
        "No se pudieron cargar productos.";
    } finally {
      loading.value = false;
    }
  };

  const saveInlineBasePrice = async (product: any) => {
    if (!product?.id) return;

    const productId = String(product.id);
    if (inlinePriceSavingId.value === productId) return;
    const nextPrice = normalizeSalePrice(product.sale_price);
    const previousPrice = normalizeSalePrice(
      inlinePriceOriginal.value[productId] ?? product.sale_price,
    );
    product.sale_price = nextPrice;

    if (nextPrice === previousPrice) return;

    inlinePriceSavingId.value = productId;
    message.value = "";
    try {
      await upsertCatalogProduct({
        ...product,
        sale_price: nextPrice,
      });
      inlinePriceOriginal.value[productId] = nextPrice;
      message.value = `Precio base actualizado: ${product.name} (${formatMoney(nextPrice)})`;
    } catch (err: any) {
      product.sale_price = previousPrice;
      message.value = err?.message || "No se pudo actualizar el precio base.";
    } finally {
      inlinePriceSavingId.value = "";
    }
  };

  const hasActiveFilters = computed(
    () =>
      productFilters.stockZero ||
      productFilters.latestWeek ||
      productFilters.missingPresentation ||
      productFilters.salePriceZero ||
      productFilters.fifoWithStock ||
      productFilters.status !== "all" ||
      productFilters.category !== "all",
  );

  const resetFilters = () => {
    productFilters.stockZero = false;
    productFilters.latestWeek = false;
    productFilters.missingPresentation = false;
    productFilters.salePriceZero = false;
    productFilters.status = "all";
    productFilters.category = "all";
    productFilters.fifoWithStock = false;
  };

  const categoryFilterOptions = computed(() => {
    const categories = new Map<string, { label: string; count: number }>();

    for (const category of categoryCatalog.value) {
      const label = String(category?.name || "").trim();
      if (!label) continue;
      const key = normalizeKey(label);
      if (!key) continue;
      if (!categories.has(key)) categories.set(key, { label, count: 0 });
    }

    for (const product of products.value) {
      const label = productCategoryLabel(product);
      const key = normalizeKey(label);
      if (!key) continue;
      const current = categories.get(key);
      if (current) {
        current.count += 1;
      } else {
        categories.set(key, { label, count: 1 });
      }
    }

    return [...categories.entries()]
      .sort((a, b) =>
        a[1].label.localeCompare(b[1].label, "es", { sensitivity: "base" }),
      )
      .map(([key, item]) => ({
        key,
        label: item.label,
        count: item.count,
      }));
  });

  const filteredProducts = computed(() => {
    const term = search.value;

    return products.value.filter((p) => {
      const categoryLabel = productCategoryLabel(p);
      const searchable =
        `${p.name || ""} ${p.sku || ""} ${p.brand || ""} ${categoryLabel}`;
      if (!matchesTokensAndFuzzy(term, searchable)) return false;

      if (productFilters.stockZero && Number(p.stock_on_hand || 0) !== 0)
        return false;
      if (productFilters.latestWeek && !isLatestWeekProduct(p)) return false;
      if (productFilters.missingPresentation && !hasMissingPresentation(p))
        return false;
      if (productFilters.salePriceZero && Number(p.sale_price || 0) !== 0)
        return false;
      if (productFilters.fifoWithStock && !hasFifoPending(p))
        return false;

      if (productFilters.status === "active" && p.active === false) return false;
      if (productFilters.status === "inactive" && p.active !== false)
        return false;
      if (productFilters.category !== "all") {
        const key = normalizeKey(categoryLabel);
        if (key !== productFilters.category) return false;
      }

      return true;
    });
  });

  // The list is paginated: back to the first page whenever the search or a filter changes.
  const page = ref(1);
  const pageSize = 50;
  watch([search, productFilters], () => {
    page.value = 1;
  });

  const productForm = useProductForm({
    products,
    unitOptions,
    loading,
    message,
    loadProducts,
  });

  return {
    ...productForm,
    canManage,
    products,
    categoryCatalog,
    loading,
    message,
    searchInput,
    productFilters,
    hasActiveFilters,
    resetFilters,
    categoryFilterOptions,
    filteredProducts,
    page,
    pageSize,
    productSummary,
    unitOptions,
    resolveUnitCode,
    unitLabel,
    missingUnitsLabel,
    loadProducts,
    upsertCatalogProduct,
    inlinePriceSavingId,
    saveInlineBasePrice,
  };
};

export type ProductsScreen = ReturnType<typeof useProducts>;

const PRODUCTS_KEY: InjectionKey<ProductsScreen> = Symbol("products");

export const provideProducts = () => {
  const screen = useProducts();
  provide(PRODUCTS_KEY, screen);
  return screen;
};

export const useProductsContext = () => {
  const screen = inject(PRODUCTS_KEY);
  if (!screen) throw new Error("useProductsContext() needs provideProducts() in the products page");
  return screen;
};
