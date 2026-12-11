import { computed, ref, type Ref } from "vue";

import {
  getHistoryQty,
  getHistoryUnitCost,
  normalizeSearchText,
  normalizeUnitName,
  type PurchaseUnits,
  type UomCatalogRow,
} from "./units";

type CorrectionDeps = PurchaseUnits & {
  uomCatalog: Ref<UomCatalogRow[]>;
  history: Ref<Array<{ id: unknown }>>;
  message: Ref<string>;
  loadData: () => Promise<void>;
};

// Details dialog of a purchase and the correction of its lines (PATCH /api/purchases/items, correctPurchase).
export const usePurchaseCorrection = ({
  uomCatalog,
  history,
  message,
  loadData,
  getUomOptions,
  getFactor,
  getUnitLabel,
  formatUnitLabel,
}: CorrectionDeps) => {
  const showDetails = ref(false);
  const selectedPurchase = ref<any>(null);
  const editingDetails = ref(false);
  const savingDetails = ref(false);
  const detailDraftItems = ref<any[]>([]);
  const detailSearch = ref("");

  const formatHistoryUnit = (item: any) =>
    formatUnitLabel(item.unit_name || item.products?.unit || "unidad");

  const detailRows = computed<any[]>(() =>
    editingDetails.value
      ? detailDraftItems.value
      : Array.isArray(selectedPurchase.value?.purchase_items)
        ? selectedPurchase.value.purchase_items
        : [],
  );

  const detailFilteredRows = computed(() => {
    const term = normalizeSearchText(detailSearch.value);
    if (!term) return detailRows.value;

    return detailRows.value.filter((item) => {
      const name = normalizeSearchText(item?.products?.name || "");
      const unit = normalizeSearchText(item?.unit_name || item?.products?.unit || "unidad");
      return name.includes(term) || unit.includes(term);
    });
  });

  const detailVisibleCount = computed(() => detailFilteredRows.value.length);
  const detailTotalCount = computed(() => detailRows.value.length);

  const detailRowAmount = (item: any) => {
    if (editingDetails.value) {
      return Number(item?.qty || 0) * Number(item?.cost_unit || 0);
    }
    return Number(item?.total_cost || 0);
  };

  const detailFilteredSubtotal = computed(() =>
    detailFilteredRows.value.reduce((sum, item) => sum + detailRowAmount(item), 0),
  );

  const detailModalTotal = computed(() => {
    if (editingDetails.value) {
      return detailDraftItems.value.reduce(
        (sum, item) => sum + Number(item.qty || 0) * Number(item.cost_unit || 0),
        0,
      );
    }
    return Number(selectedPurchase.value?.total_cost || 0);
  });

  const buildDetailDraft = (item: any) => ({
    id: String(item?.id || ""),
    product_id: String(item?.product_id || ""),
    qty: getHistoryQty(item),
    unit_name: normalizeUnitName(item?.unit_name || item?.products?.unit || "unidad"),
    cost_unit: getHistoryUnitCost(item),
    products: item?.products || null,
  });

  const startEditingDetails = () => {
    const rows = Array.isArray(selectedPurchase.value?.purchase_items)
      ? selectedPurchase.value.purchase_items
      : [];
    detailDraftItems.value = rows.map(buildDetailDraft);
    editingDetails.value = true;
    message.value = "";
  };

  const cancelEditingDetails = () => {
    editingDetails.value = false;
    detailDraftItems.value = [];
  };

  const detailLineUnitOptions = (item: any) => {
    const productId = String(item?.product_id || "");
    if (!productId) {
      const fromCatalog = (uomCatalog.value || []).map((row) => ({
        unit_name: normalizeUnitName(row.code),
        label: row.label,
        factor_to_base: 1,
        configured: true,
      }));
      if (fromCatalog.length) return fromCatalog;

      const unit = normalizeUnitName(item?.unit_name || "unidad");
      return [{ unit_name: unit, label: formatUnitLabel(unit), factor_to_base: 1, configured: true }];
    }

    // Always the whole unit catalog (from the DB); units without a factor for this product show "(sin factor)".
    return getUomOptions(productId);
  };

  const saveDetailsChanges = async () => {
    const purchaseId = String(selectedPurchase.value?.id || "");
    if (!purchaseId || !detailDraftItems.value.length) return;

    const currentRows = Array.isArray(selectedPurchase.value?.purchase_items)
      ? selectedPurchase.value.purchase_items
      : [];
    const originalById = new Map<
      string,
      { qty: number; unit_name: string; cost_unit: number; factor_to_base: number }
    >();
    for (const row of currentRows) {
      const rowId = String(row?.id || "");
      if (!rowId) continue;
      originalById.set(rowId, {
        qty: Number(getHistoryQty(row).toFixed(3)),
        unit_name: normalizeUnitName(row?.unit_name || row?.products?.unit || "unidad"),
        cost_unit: Number(getHistoryUnitCost(row).toFixed(2)),
        factor_to_base: Number(row?.factor_to_base || 0),
      });
    }

    let changed: Array<{
      id: string;
      product_id: string;
      qty: number;
      unit_name: string;
      cost_unit: number;
    }> = [];
    try {
      const cleaned = detailDraftItems.value.map((item) => {
        const productId = String(item?.product_id || "");
        const unitName = normalizeUnitName(item?.unit_name || "");
        const original = originalById.get(String(item.id));
        const qty = Number(Number(original?.qty || item?.qty || 0).toFixed(3));
        const costUnit = Number(Number(original?.cost_unit || item?.cost_unit || 0).toFixed(2));

        if (!productId) throw new Error("Producto inválido en detalle.");
        if (!original) throw new Error("Detalle de compra inválido.");
        if (!unitName) throw new Error("Unidad inválida en detalle.");
        if (!Number.isFinite(qty) || qty <= 0) {
          throw new Error("Cantidad inválida en detalle.");
        }
        if (!Number.isFinite(costUnit) || costUnit < 0) {
          throw new Error("Costo inválido en detalle.");
        }

        return {
          id: String(item.id),
          product_id: productId,
          qty,
          unit_name: unitName,
          cost_unit: costUnit,
        };
      });

      changed = cleaned.filter((item) => {
        const original = originalById.get(item.id);
        if (!original) return true;
        return original.unit_name !== item.unit_name;
      });

      if (!changed.length) {
        message.value = "No hay cambios para guardar.";
        return;
      }

      for (const item of changed) {
        const factorFromConfig = getFactor(item.product_id, item.unit_name);
        const original = originalById.get(item.id);
        const factorFromOriginal =
          original && original.unit_name === item.unit_name
            ? Number(original.factor_to_base || 0)
            : 0;

        if (factorFromConfig <= 0 && factorFromOriginal <= 0) {
          throw new Error(`Configura factor para "${getUnitLabel(item.unit_name)}" en el producto.`);
        }
      }
    } catch (err: any) {
      message.value = err?.message || "No se pudo validar el detalle.";
      return;
    }

    savingDetails.value = true;
    message.value = "";
    try {
      await $fetch("/api/purchases/items", {
        method: "PATCH",
        body: {
          purchase_id: purchaseId,
          items: changed,
        },
      });

      await loadData();
      const refreshed = history.value.find((row) => String(row.id) === purchaseId);
      selectedPurchase.value = refreshed || null;
      editingDetails.value = false;
      detailDraftItems.value = [];
      message.value = "Detalle de compra actualizado.";
    } catch (err: any) {
      message.value = err?.data?.statusMessage || err?.message || "No se pudo actualizar el detalle.";
    } finally {
      savingDetails.value = false;
    }
  };

  const openDetails = (purchase: any) => {
    selectedPurchase.value = purchase;
    editingDetails.value = false;
    detailDraftItems.value = [];
    detailSearch.value = "";
    showDetails.value = true;
  };

  const closeDetails = () => {
    if (savingDetails.value) return;
    showDetails.value = false;
    selectedPurchase.value = null;
    editingDetails.value = false;
    detailDraftItems.value = [];
    detailSearch.value = "";
  };

  return {
    showDetails,
    selectedPurchase,
    editingDetails,
    savingDetails,
    detailSearch,
    detailFilteredRows,
    detailVisibleCount,
    detailTotalCount,
    detailRowAmount,
    formatHistoryUnit,
    detailFilteredSubtotal,
    detailModalTotal,
    startEditingDetails,
    cancelEditingDetails,
    detailLineUnitOptions,
    saveDetailsChanges,
    openDetails,
    closeDetails,
  };
};
