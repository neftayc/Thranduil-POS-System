import { ref } from "vue";

import {
  defaultCustomerGroups,
  defaultPaymentMethods,
  normalizePaymentCode,
  normalizeUnitName,
  type UomOption,
} from "./model";

export type SalesPageData = {
  products: any[];
  conversions: any[];
  paymentMethods: any[];
  customers: any[];
  customerGroups: any[];
  salesHistory: any[];
};

// Products, units, customers and payment methods the POS loads from /api/sales/page.
export const useSalesCatalog = () => {
  const products = ref<any[]>([]);
  const productUoms = ref<Record<string, UomOption[]>>({});
  const customers = ref<any[]>([]);
  const customerGroups = ref<Array<{ code: string; label: string }>>([]);
  const paymentMethods = ref<Array<{ code: string; label: string }>>([]);

  const applyCatalog = (
    conversions: any[],
    paymentData: any[],
    customerGroupData: any[],
  ) => {
    customerGroups.value = customerGroupData.length
      ? customerGroupData
      : defaultCustomerGroups();

    const map: Record<string, UomOption[]> = {};
    for (const product of products.value) {
      map[product.id] = [
        {
          unit_name: normalizeUnitName(product.unit || "unidad"),
          factor_to_base: 1,
        },
      ];
    }

    for (const row of conversions || []) {
      const productId = row.product_id;
      const unitName = normalizeUnitName(row.unit_name || "");
      const factor = toNumber(row.factor_to_base, 0);
      if (!productId || !unitName || factor <= 0) continue;
      if (!map[productId]) map[productId] = [];
      if (map[productId].some((opt) => opt.unit_name === unitName)) continue;
      map[productId].push({ unit_name: unitName, factor_to_base: factor });
    }
    productUoms.value = map;

    paymentMethods.value = (paymentData || []).map((item) => ({
      code: normalizePaymentCode(item.code || ""),
      label: String(item.label || item.code || ""),
    }));
    if (!paymentMethods.value.length) {
      paymentMethods.value = defaultPaymentMethods();
    }
  };

  const paymentLabel = (value: string) => {
    const code = normalizePaymentCode(value);
    const match = paymentMethods.value.find((item) => item.code === code);
    return match?.label || String(value || "Efectivo");
  };

  // A known payment code, or the first available one.
  const pickPaymentMethod = (code: string) =>
    paymentMethods.value.some((method) => method.code === code)
      ? code
      : paymentMethods.value[0]?.code || "efectivo";

  const customerNameById = (value: string | null) => {
    if (!value) return "Consumidor Final";
    return (
      customers.value.find((customer) => customer.id === value)?.name || "Cliente"
    );
  };

  const hasCustomer = (id: string | null | undefined) =>
    customers.value.some((customer) => customer.id === id);

  const getProductById = (productId: string) =>
    products.value.find((item) => item.id === productId);

  const getUomOptions = (productId: string) => productUoms.value[productId] || [];

  const getFactor = (productId: string, unitName: string) => {
    const selected = normalizeUnitName(unitName);
    const option = getUomOptions(productId).find(
      (item) => item.unit_name === selected,
    );
    return toNumber(option?.factor_to_base, 1);
  };

  const getStock = (productId: string) => {
    const product = products.value.find((item) => item.id === productId);
    return toNumber(product?.stock_on_hand, 0);
  };

  return {
    products,
    productUoms,
    customers,
    customerGroups,
    paymentMethods,
    applyCatalog,
    paymentLabel,
    pickPaymentMethod,
    customerNameById,
    hasCustomer,
    getProductById,
    getUomOptions,
    getFactor,
    getStock,
  };
};

export type SalesCatalog = ReturnType<typeof useSalesCatalog>;
