import type { Ref } from "vue";

export type UomCatalogRow = { code: string; label: string };
export type ProductUom = { unit_name: string; factor_to_base: number };

export const normalizeUnitName = (value: string) => String(value || "").toLowerCase().trim();

export const normalizeSearchText = (value: unknown) =>
  String(value || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();

// Units a product can be bought in: its base unit (factor 1) plus its active presentations.
export const buildProductUoms = (
  products: ReadonlyArray<{ id: string; unit?: string | null }>,
  conversions: ReadonlyArray<{ product_id?: string; unit_name?: string; factor_to_base?: number | string }>,
) => {
  const map: Record<string, ProductUom[]> = {};
  for (const product of products) {
    map[product.id] = [
      { unit_name: String(product.unit || "unidad").toLowerCase(), factor_to_base: 1 },
    ];
  }

  for (const row of conversions || []) {
    const productId = row.product_id;
    const unitName = String(row.unit_name || "").toLowerCase().trim();
    const factor = Number(row.factor_to_base || 0);
    if (!productId || !unitName || factor <= 0) continue;
    if (!map[productId]) map[productId] = [];
    if (map[productId].some((opt) => opt.unit_name === unitName)) continue;
    map[productId].push({ unit_name: unitName, factor_to_base: factor });
  }

  return map;
};

// The whole unit catalog for a product; units without a factor for it are marked as not configured.
export const usePurchaseUnits = (
  uomCatalog: Ref<UomCatalogRow[]>,
  productUoms: Ref<Record<string, ProductUom[]>>,
) => {
  const getUnitLabel = (unitName: string) => {
    const code = normalizeUnitName(unitName);
    const found = uomCatalog.value.find((item) => normalizeUnitName(item.code) === code);
    if (found) return found.label;
    return code ? code.charAt(0).toUpperCase() + code.slice(1) : "Unidad";
  };

  const getUomOptions = (productId: string) => {
    const configured = productUoms.value[productId] || [];
    const factors = new Map<string, number>();
    configured.forEach((row) => {
      factors.set(normalizeUnitName(row.unit_name), Number(row.factor_to_base || 0));
    });

    const options = (uomCatalog.value || []).map((row) => {
      const code = normalizeUnitName(row.code);
      const factor = Number(factors.get(code) || 0);
      return {
        unit_name: code,
        label: row.label,
        factor_to_base: factor,
        configured: factor > 0,
      };
    });

    configured.forEach((row) => {
      const code = normalizeUnitName(row.unit_name);
      if (!options.some((opt) => opt.unit_name === code)) {
        options.push({
          unit_name: code,
          label: getUnitLabel(code),
          factor_to_base: Number(row.factor_to_base || 0),
          configured: Number(row.factor_to_base || 0) > 0,
        });
      }
    });

    return options;
  };

  const getFactor = (productId: string, unitName: string) => {
    const selected = normalizeUnitName(unitName);
    const option = getUomOptions(productId).find((item) => item.unit_name === selected);
    return Number(option?.factor_to_base || 0);
  };

  const formatUnitLabel = (value: string) => {
    return getUnitLabel(value);
  };

  return { getUnitLabel, getUomOptions, getFactor, formatUnitLabel };
};

export type PurchaseUnits = ReturnType<typeof usePurchaseUnits>;

// A stored line read in the unit it was bought in, falling back to the base unit.
export const getHistoryQty = (item: any) => {
  const qtyUom = toNumber(item?.qty_uom);
  if (qtyUom > 0) return qtyUom;

  const qtyBase = toNumber(item?.qty);
  if (qtyBase > 0) return qtyBase;

  return qtyUom || qtyBase;
};

export const getHistoryUnitCost = (item: any) => {
  const costUom = toNumber(item?.cost_unit_uom);
  if (costUom > 0) return costUom;

  const costBase = toNumber(item?.cost_unit);
  if (costBase > 0) return costBase;

  const qty = getHistoryQty(item);
  const total = toNumber(item?.total_cost);
  if (qty > 0 && total > 0) return total / qty;

  return costUom || costBase;
};

export const formatHistoryQty = (item: any) => {
  return getHistoryQty(item).toFixed(0);
};

export const formatHistoryCost = (item: any) => {
  return getHistoryUnitCost(item).toFixed(2);
};
