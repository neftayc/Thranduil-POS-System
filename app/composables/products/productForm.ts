// Create/edit form of the products screen: fields, base price adjustment and presentations (F9-T5).
import { computed, reactive, ref, type Ref } from "vue";

import {
  cleanSku,
  normalizeUnitCode,
  resolveUnitCode,
  roundMoney,
  type ConversionRow,
  type UnitOption,
} from "./model";

type ProductFormDeps = {
  products: Ref<any[]>;
  unitOptions: Ref<UnitOption[]>;
  loading: Ref<boolean>;
  message: Ref<string>;
  loadProducts: () => Promise<void>;
};

export const upsertCatalogProduct = async (payload: any) => {
  const res = await $fetch<{ id: string }>("/api/products/catalog-upsert", {
    method: "POST",
    body: {
      p_id: payload.id || null,
      p_sku: payload.sku || null,
      p_name: payload.name,
      p_unit: payload.unit || "unidad",
      p_brand: payload.brand || null,
      p_category_name: payload.category_name || null,
      p_barcode: payload.barcode || null,
      p_active: payload.active !== false,
      p_sale_price: Number(payload.sale_price || 0),
      p_min_stock: Number(payload.min_stock || 0),
      // Only a new product takes an opening stock (it enters as an adjustment); the server ignores it on edits.
      p_initial_stock: payload.id ? null : String(payload.stock_on_hand || 0),
      p_initial_cost: payload.id ? null : String(payload.avg_cost || 0),
      p_currency: "PEN",
    },
  });

  return String(res.id);
};

export const useProductForm = (deps: ProductFormDeps) => {
  const { products, unitOptions, loading, message } = deps;
  const showForm = ref(false);

  const form = reactive({
    id: "",
    sku: "",
    name: "",
    brand: "",
    category_name: "",
    barcode: "",
    unit: "unidad",
    sale_price: 0,
    stock_on_hand: 0,
    avg_cost: 0,
    min_stock: 0,
    active: true,
    unit_conversions: [] as ConversionRow[],
  });

  const isEditing = computed(() => Boolean(form.id));

  const priceAdjust = reactive({
    mode: "percent" as "percent" | "amount",
    value: 0,
    margin_pct: 30,
  });

  const currentMarginPct = computed(() => {
    const cost = Number(form.avg_cost || 0);
    const sale = Number(form.sale_price || 0);
    if (cost <= 0 || sale <= 0) return null;
    return Number((((sale - cost) / cost) * 100).toFixed(2));
  });

  const applyPriceAdjustment = (direction: "up" | "down") => {
    const current = Number(form.sale_price || 0);
    const value = Number(priceAdjust.value || 0);
    if (!Number.isFinite(value) || value <= 0) {
      message.value = "Ingresa un valor válido para ajustar el precio.";
      return;
    }

    let next = current;
    if (priceAdjust.mode === "percent") {
      const ratio = value / 100;
      next = direction === "up" ? current * (1 + ratio) : current * (1 - ratio);
    } else {
      next = direction === "up" ? current + value : current - value;
    }

    form.sale_price = roundMoney(next);
    message.value = `Precio base actualizado a ${formatMoney(form.sale_price)}`;
  };

  const setPriceFromMargin = () => {
    const cost = Number(form.avg_cost || 0);
    const margin = Number(priceAdjust.margin_pct || 0);

    if (!Number.isFinite(cost) || cost <= 0) {
      message.value = "Define primero un costo promedio mayor a 0.";
      return;
    }

    if (!Number.isFinite(margin) || margin < 0) {
      message.value = "El margen debe ser 0 o mayor.";
      return;
    }

    form.sale_price = roundMoney(cost * (1 + margin / 100));
    message.value = `Precio base calculado por margen: ${formatMoney(form.sale_price)}`;
  };

  const resetForm = () => {
    form.id = "";
    form.sku = "";
    form.name = "";
    form.brand = "";
    form.category_name = "";
    form.barcode = "";
    form.unit = "unidad";
    form.sale_price = 0;
    form.stock_on_hand = 0;
    form.avg_cost = 0;
    form.min_stock = 0;
    form.active = true;
    form.unit_conversions = [];
    priceAdjust.mode = "percent";
    priceAdjust.value = 0;
    priceAdjust.margin_pct = 30;
  };

  const openCreateForm = () => {
    resetForm();
    showForm.value = true;
  };

  const closeForm = () => {
    resetForm();
    showForm.value = false;
  };

  const sanitizeConversions = (baseUnit: string) => {
    const base = normalizeUnitCode(baseUnit);
    const unique = new Set<string>();

    return (form.unit_conversions || [])
      .map((row) => ({
        unit_name: normalizeUnitCode(row.unit_name),
        factor_to_base: Number(row.factor_to_base || 0),
        is_active: row.is_active !== false,
      }))
      .filter((row) => {
        if (!row.unit_name || row.unit_name === base) return false;
        if (!Number.isFinite(row.factor_to_base) || row.factor_to_base <= 0)
          return false;
        if (unique.has(row.unit_name)) return false;
        unique.add(row.unit_name);
        return true;
      });
  };

  const conversionOptions = (currentCode = "") => {
    const current = normalizeUnitCode(currentCode);
    const base = normalizeUnitCode(form.unit);
    const used = new Set(
      form.unit_conversions
        .map((row) => normalizeUnitCode(row.unit_name))
        .filter((code) => code && code !== current),
    );

    return unitOptions.value.filter(
      (item) =>
        item.code !== base && (!used.has(item.code) || item.code === current),
    );
  };

  const addConversionRow = () => {
    form.unit_conversions.push({
      unit_name: "",
      factor_to_base: 1,
      is_active: true,
    });
  };

  const removeConversionRow = (index: number) => {
    form.unit_conversions.splice(index, 1);
  };

  const syncProductConversions = async (productId: string, baseUnit: string) => {
    const payload = sanitizeConversions(baseUnit);
    await $fetch("/api/products/conversions-replace", {
      method: "POST",
      body: {
        p_product_id: productId,
        p_items: payload,
      },
    });
  };

  const loadProductConversions = async (productId: string, baseUnit: string) => {
    const res = await $fetch<{ items: any[] }>(
      `/api/products/${productId}/conversions`,
    );

    const baseCode = normalizeUnitCode(baseUnit);
    form.unit_conversions = (res.items || [])
      .map((row) => ({
        unit_name: normalizeUnitCode(row.unit_name),
        factor_to_base: Number(row.factor_to_base || 0),
        is_active: row.is_active !== false,
      }))
      .filter((row) => row.unit_name !== baseCode);
  };

  const normalizeSkuKey = (value: any) =>
    String(value || "")
      .trim()
      .toUpperCase();

  const skuExists = (sku: string, excludeId = "") => {
    const key = normalizeSkuKey(sku);
    if (!key) return false;
    return products.value.some((product) => {
      const productId = String(product?.id || "");
      if (excludeId && productId === excludeId) return false;
      return normalizeSkuKey(product?.sku) === key;
    });
  };

  const generateRegisterSku = (name: string) => {
    const base = String(name || "")
      .toUpperCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^A-Z0-9]+/g, "")
      .slice(0, 8) || "ITEM";

    for (let attempt = 0; attempt < 20; attempt += 1) {
      const rawTail =
        typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
          ? crypto.randomUUID().split("-")[0]
          : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
      const tail = String(rawTail)
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, "")
        .slice(0, 8);
      const candidate = `SKU-${base}-${tail || String(Date.now()).slice(-6)}`;
      if (!skuExists(candidate)) return candidate;
    }

    return `SKU-${base}-${Date.now().toString(36).toUpperCase()}`;
  };

  const saveProduct = async () => {
    loading.value = true;
    message.value = "";
    try {
      let generatedSku = "";
      const typedSku = cleanSku(form.sku);
      if (!isEditing.value && !typedSku) {
        generatedSku = generateRegisterSku(form.name);
        form.sku = generatedSku;
      } else {
        form.sku = typedSku;
      }

      const baseUnit = resolveUnitCode(unitOptions.value, form.unit || "unidad");
      form.unit = baseUnit;
      const productId = await upsertCatalogProduct({
        ...form,
        sku: cleanSku(form.sku),
      });
      await syncProductConversions(productId, baseUnit);
      await deps.loadProducts();
      resetForm();
      showForm.value = false;
      message.value = generatedSku
        ? `Producto guardado correctamente. Código generado: ${generatedSku}`
        : "Producto guardado correctamente.";
    } catch (err: any) {
      message.value = err?.message || "No se pudo guardar el producto.";
    } finally {
      loading.value = false;
    }
  };

  const editProduct = async (product: any) => {
    form.id = product.id;
    form.sku = product.sku || "";
    form.name = product.name || "";
    form.brand = product.brand || "";
    form.category_name = product.category_name || product.product_type || "";
    form.barcode = product.barcode || "";
    form.unit = resolveUnitCode(unitOptions.value, product.unit || "unidad");
    form.sale_price = Number(product.sale_price || 0);
    form.stock_on_hand = Number(product.stock_on_hand || 0);
    form.avg_cost = Number(product.avg_cost || 0);
    form.min_stock = Number(product.min_stock || 0);
    form.active = product.active !== false;
    form.unit_conversions = [];
    try {
      await loadProductConversions(product.id, form.unit || "unidad");
    } catch (err: any) {
      message.value =
        err?.data?.statusMessage ||
        err?.message ||
        "No se pudieron cargar las presentaciones.";
    }
    showForm.value = true;
  };

  return {
    form,
    showForm,
    isEditing,
    priceAdjust,
    currentMarginPct,
    applyPriceAdjustment,
    setPriceFromMargin,
    resetForm,
    openCreateForm,
    closeForm,
    conversionOptions,
    addConversionRow,
    removeConversionRow,
    saveProduct,
    editProduct,
  };
};
