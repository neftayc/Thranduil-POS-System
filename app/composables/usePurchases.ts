import { computed, inject, provide, ref, type InjectionKey } from "vue";

import { usePurchaseCorrection } from "./purchases/purchaseCorrection";
import {
  buildProductUoms,
  normalizeUnitName,
  usePurchaseUnits,
  type ProductUom,
  type UomCatalogRow,
} from "./purchases/units";

// State of the purchases screen (history, register form and line correction), shared with its components (F9-T8).
export const usePurchases = () => {
  const { canManage } = useSessionRole();
  const suppliers = ref<any[]>([]);
  const products = ref<any[]>([]);
  const uomCatalog = ref<UomCatalogRow[]>([]);
  const productUoms = ref<Record<string, ProductUom[]>>({});
  const history = ref<any[]>([]);
  const message = ref("");
  const loading = ref(false);
  const showRegisterModal = ref(false);

  const supplierId = ref<string | null>(null);
  const invoiceNo = ref("");
  const makeLine = () => ({ product_id: "", qty: 1, unit_name: "", factor_to_base: 1, cost_unit: 0 });
  const items = ref<any[]>([makeLine()]);

  // One id per purchase being registered: a retry or double click returns the same purchase (F5-T7).
  const requestId = ref(crypto.randomUUID());

  const units = usePurchaseUnits(uomCatalog, productUoms);
  const { getUnitLabel, getUomOptions, getFactor } = units;

  const loadData = async () => {
    message.value = "";
    try {
      const data = await $fetch<{
        uomCatalog: UomCatalogRow[];
        suppliers: any[];
        products: any[];
        conversions: any[];
        history: any[];
      }>("/api/purchases/page");

      uomCatalog.value = data.uomCatalog || [{ code: "unidad", label: "Unidad" }];
      if (!uomCatalog.value.some((item) => String(item.code || "").toLowerCase() === "unidad")) {
        uomCatalog.value.unshift({ code: "unidad", label: "Unidad" });
      }

      suppliers.value = data.suppliers || [];
      products.value = data.products || [];

      const uomData = Array.isArray(data.conversions) ? data.conversions : [];
      productUoms.value = buildProductUoms(products.value, uomData);

      history.value = data.history || [];
    } catch (err: any) {
      message.value = err?.data?.statusMessage || err?.message || "No se pudo cargar compras.";
    }
  };

  const addLine = () => {
    items.value.push(makeLine());
  };

  const removeLine = (index: number) => {
    items.value.splice(index, 1);
    if (!items.value.length) addLine();
  };

  const getProduct = (productId: string) =>
    products.value.find((p) => p.id === productId);

  const onSelectProduct = (item: any) => {
    const product = getProduct(item.product_id);
    if (!product) return;

    const options = getUomOptions(product.id);
    const selected = normalizeUnitName(item.unit_name);
    const exists = options.some((opt) => opt.unit_name === selected);
    const defaultOption = options.find((opt) => opt.configured) || options[0];
    item.unit_name = exists
      ? selected
      : String(defaultOption?.unit_name || product.unit || "unidad").toLowerCase();

    item.factor_to_base = getFactor(product.id, item.unit_name);
    if (item.factor_to_base <= 0) {
      message.value = `Configura el factor de "${getUnitLabel(item.unit_name)}" para ${product.name} en Productos.`;
    } else {
      message.value = "";
    }

    if (Number(item.cost_unit || 0) === 0) {
      const factor = Number(item.factor_to_base || 1);
      item.cost_unit = Number((Number(product.avg_cost || 0) * factor).toFixed(4));
    }
  };

  const onChangeUnit = (item: any) => {
    const product = getProduct(item.product_id);
    if (!product) return;

    const nextFactor = getFactor(product.id, item.unit_name);

    if (nextFactor <= 0) {
      item.factor_to_base = 0;
      message.value = `La unidad "${getUnitLabel(item.unit_name)}" no tiene factor para ${product.name}.`;
      return;
    }

    item.factor_to_base = nextFactor;
    message.value = "";
  };

  const total = computed(() =>
    items.value.reduce(
      (sum, item) => sum + Number(item.qty || 0) * Number(item.cost_unit || 0),
      0,
    ),
  );

  const submitPurchase = async () => {
    message.value = "";
    loading.value = true;
    try {
      const cleaned = items.value
        .filter((item) => item.product_id && Number(item.qty) > 0)
        .map((item) => ({
          product_id: item.product_id,
          qty: Number(item.qty),
          unit_name: normalizeUnitName(item.unit_name),
          cost_unit: Number(item.cost_unit || 0),
        }));

      if (!cleaned.length) {
        message.value = "Agrega al menos un producto con cantidad válida.";
        return;
      }

      const missingFactor = cleaned.find(
        (item) => getFactor(item.product_id, item.unit_name) <= 0,
      );
      if (missingFactor) {
        const product = getProduct(missingFactor.product_id);
        message.value = `Configura factor para "${getUnitLabel(missingFactor.unit_name)}" en ${product?.name || "el producto"}.`;
        return;
      }

      await $fetch("/api/purchases/create", {
        method: "POST",
        body: {
          supplier_id: supplierId.value,
          invoice_no: invoiceNo.value || null,
          items: cleaned,
          client_request_id: requestId.value,
        },
      });
      requestId.value = crypto.randomUUID();

      invoiceNo.value = "";
      supplierId.value = null;
      items.value = [makeLine()];
      showRegisterModal.value = false;
      // loadData() clears the message, so the confirmation goes after it.
      await loadData();
      message.value = "Compra registrada correctamente.";
    } catch (err: any) {
      message.value = err?.data?.statusMessage || err?.message || "No se pudo registrar la compra.";
    } finally {
      loading.value = false;
    }
  };

  const openRegisterModal = () => {
    message.value = "";
    showRegisterModal.value = true;
  };

  const closeRegisterModal = () => {
    if (loading.value) return;
    showRegisterModal.value = false;
  };

  const correction = usePurchaseCorrection({ ...units, uomCatalog, history, message, loadData });

  return {
    ...units,
    ...correction,
    canManage,
    suppliers,
    products,
    history,
    message,
    loading,
    showRegisterModal,
    supplierId,
    invoiceNo,
    items,
    total,
    loadData,
    addLine,
    removeLine,
    onSelectProduct,
    onChangeUnit,
    submitPurchase,
    openRegisterModal,
    closeRegisterModal,
  };
};

export type PurchasesScreen = ReturnType<typeof usePurchases>;

const PURCHASES_KEY: InjectionKey<PurchasesScreen> = Symbol("purchases");

export const providePurchases = () => {
  const screen = usePurchases();
  provide(PURCHASES_KEY, screen);
  return screen;
};

export const usePurchasesContext = () => {
  const screen = inject(PURCHASES_KEY);
  if (!screen) throw new Error("usePurchasesContext() needs providePurchases() in the purchases page");
  return screen;
};
