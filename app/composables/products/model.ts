// Products screen: types and pure helpers shared by its composables and components (F9-T5).

export type UnitOption = { code: string; label: string };
export type CategoryOption = { id: string; code: string; name: string };
export type ConversionRow = { unit_name: string; factor_to_base: number; is_active: boolean };

export type ProductFilters = {
  stockZero: boolean;
  latestWeek: boolean;
  missingPresentation: boolean;
  salePriceZero: boolean;
  status: "all" | "active" | "inactive";
  category: string;
  fifoWithStock: boolean;
};

export const DEFAULT_UNITS: UnitOption[] = [{ code: "unidad", label: "Unidad" }];

export const roundMoney = (value: number) => Number(Math.max(0, value).toFixed(2));
export const normalizeSalePrice = (value: any) => roundMoney(Number(value || 0));

export const normalizeUnitCode = (value: any) =>
  String(value || "")
    .trim()
    .toLowerCase();

// A unit typed as code or label (also in plural) to its catalog code; unknown units fall back to "unidad".
export const resolveUnitCode = (units: UnitOption[], raw: any) => {
  const value = normalizeUnitCode(raw);
  if (!value) return "unidad";

  const match = units.find((item) => {
    const label = normalizeUnitCode(item.label);
    return (
      item.code === value ||
      label === value ||
      `${item.code}s` === value ||
      `${label}s` === value
    );
  });

  return match?.code || "unidad";
};

// Lowercase, no accents, non-alphanumerics as "_": spreadsheet headers and category filter keys.
export const normalizeKey = (value: any) =>
  String(value || "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");

// The "nuevo" tag some spreadsheets put in the code column means "no code".
export const cleanSku = (value: string) => {
  const normalized = String(value || "").trim();
  if (!normalized) return "";
  if (normalizeKey(normalized) === "nuevo") return "";
  return normalized;
};

export const isErrorMessage = (message: string, words: string[]) => {
  const text = message.toLowerCase();
  return words.some((word) => text.includes(word));
};

export const productCategoryLabel = (product: any) => {
  const label = String(product?.category_name || product?.product_type || "").trim();
  return label || "Sin categoría";
};

export const hasMissingPresentation = (product: any) => {
  const missing = Array.isArray(product?.missing_purchase_units)
    ? product.missing_purchase_units
    : [];
  if (missing.length > 0) return true;
  return product?.needs_presentation_setup === true;
};

export const isLatestWeekProduct = (product: any) => {
  const createdAt = product?.created_at ? new Date(product.created_at) : null;
  if (!createdAt || Number.isNaN(createdAt.getTime())) return false;
  const weekAgo = new Date();
  weekAgo.setDate(weekAgo.getDate() - 7);
  return createdAt >= weekAgo;
};

export const formatStockQty = (value: any) => {
  const numeric = Number(value || 0);
  if (!Number.isFinite(numeric) || numeric <= 0) return "0";
  return String(Math.round(numeric));
};

export const hasFifoPending = (product: any) => {
  if (product?.fifo_has_pending === true) return true;
  if (product?.fifo_has_pending === false) return false;
  const fifoQty = Number(product?.fifo_next_qty || 0);
  const stock = Number(product?.stock_on_hand || 0);
  if (!Number.isFinite(fifoQty) || !Number.isFinite(stock)) return false;
  if (fifoQty <= 0 || stock <= 0) return false;
  return fifoQty < stock - 0.0005;
};

export const fifoCostDisplay = (product: any) => {
  if (!hasFifoPending(product)) {
    const lastCost = Number(product?.last_purchase_cost || 0);
    if (lastCost > 0) return lastCost.toFixed(2);
  }

  const nextCost = Number(product?.fifo_next_cost || 0);
  if (nextCost > 0) return nextCost.toFixed(2);

  const stockQty = Number(product?.fifo_stock_qty || 0);
  if (stockQty > 0) {
    const stockValue = Number(product?.fifo_stock_value || 0);
    return (stockValue / stockQty).toFixed(2);
  }

  return "0.00";
};

export const fifoStockHint = (product: any) => {
  if (hasFifoPending(product)) {
    return `FIFO: ${formatStockQty(product?.fifo_next_qty)} und`;
  }
  return "";
};

// Margin over average cost shown under the list price (display only, as before).
export const marginPct = (product: any) =>
  ((Number(product.sale_price || 0) - Number(product.avg_cost || 0)) /
    Number(product.avg_cost || 0)) *
  100;
