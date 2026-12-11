import { computed, ref, type Ref } from "vue";

import type { SalesCatalog } from "./catalog";
import {
  HOLD_STORAGE_KEY,
  cloneCart,
  heldSaleTotal,
  isErrorMessage,
  mapDbOrder,
  normalizeUnitName,
  nowIso,
  round2,
  round4,
  type CartItem,
  type HeldSale,
  type SalesTab,
} from "./model";
import type { SaleCart } from "./useSaleCart";

type HeldSalesDeps = {
  message: Ref<string>;
  activeTab: Ref<SalesTab>;
  catalog: SalesCatalog;
  sale: SaleCart;
  // Reloads the page data after charging an order.
  reload: () => Promise<unknown>;
};

const buildOrderPayloadItems = (items: CartItem[]) =>
  items
    .filter((item) => item.product_id && toNumber(item.qty, 0) > 0)
    .map((item) => ({
      product_id: item.product_id,
      qty: Math.max(1, Math.trunc(toNumber(item.qty, 1))),
      unit_name: normalizeUnitName(item.unit_name),
      price_unit: round4(item.price_unit),
      // A price that differs from the automatic one needs a reason (create_sales_order, F0-T9).
      manual_discount_reason:
        Math.abs(toNumber(item.price_unit, 0) - toNumber(item.auto_price_unit, 0)) > 0.0001
          ? String(item.manual_discount_reason || "").trim() || "Ajuste manual"
          : null,
    }));

// Held sales (orders): save the cart as an order, edit it back in the POS, cancel it or charge it.
export const useHeldSales = ({ message, activeTab, catalog, sale, reload }: HeldSalesDeps) => {
  const { paymentMethods, pickPaymentMethod, hasCustomer, customerNameById } = catalog;
  const { cart, customerId, paymentMethod, latestReceipt, refreshCartPricing, resetCurrentSale } = sale;

  const heldSales = ref<HeldSale[]>([]);
  const holdName = ref("");
  const selectedHeldSaleId = ref<string | null>(null);
  const checkoutPaymentMethod = ref("efectivo");
  const checkoutMessage = ref("");
  const checkoutLoading = ref(false);

  const heldSalesCount = computed(() => heldSales.value.length);
  const defaultHoldSaleName = computed(
    () => `En espera ${heldSales.value.length + 1}`,
  );
  const checkoutMessageIsError = computed(() => isErrorMessage(checkoutMessage.value));

  const selectedHeldSale = computed(() => {
    if (!selectedHeldSaleId.value) return null;
    return (
      heldSales.value.find((sale) => sale.id === selectedHeldSaleId.value) || null
    );
  });

  const syncHeldSaleSelection = () => {
    if (!heldSales.value.length) {
      selectedHeldSaleId.value = null;
      checkoutPaymentMethod.value = paymentMethods.value[0]?.code || "efectivo";
      return;
    }

    if (
      !selectedHeldSaleId.value ||
      !heldSales.value.some((sale) => sale.id === selectedHeldSaleId.value)
    ) {
      selectedHeldSaleId.value = heldSales.value[0].id;
    }

    const selected = heldSales.value.find(
      (sale) => sale.id === selectedHeldSaleId.value,
    );
    if (!selected) return;
    if (
      !paymentMethods.value.some(
        (method) => method.code === checkoutPaymentMethod.value,
      )
    ) {
      checkoutPaymentMethod.value = selected.payment_method;
    }
  };

  const loadHeldSales = async () => {
    const res = await $fetch<{ orders: any[] }>("/api/sales/held");

    heldSales.value = (res.orders || [])
      .map((row: any) => mapDbOrder(row))
      .filter((sale: HeldSale) => sale.items.length > 0);
    syncHeldSaleSelection();
  };

  // F6-T8 (transition): held sales that an old version kept only in this browser are offered as orders once, then
  // removed from it. Drop this and HOLD_STORAGE_KEY once every POS has opened this version.
  const uploadLocalHeldSales = async () => {
    if (!process.client) return;
    let local: any[] = [];
    try {
      const parsed = JSON.parse(localStorage.getItem(HOLD_STORAGE_KEY) || "[]");
      local = Array.isArray(parsed) ? parsed.filter((sale) => Array.isArray(sale?.items) && sale.items.length) : [];
    } catch {
      local = [];
    }
    if (!local.length) return localStorage.removeItem(HOLD_STORAGE_KEY);
    if (!window.confirm(`Hay ${local.length} venta(s) en espera guardadas solo en este equipo. ¿Subirlas como pedidos?`)) return;
    for (const sale of local) {
      await $fetch("/api/sales/hold", {
        method: "POST",
        body: {
          customer_id: sale.customer_id || null,
          payment_method: sale.payment_method || null,
          notes: String(sale.name || "En espera"),
          // At the current price: a browser-only hold never had a price agreed on the server.
          items: sale.items.map((item: any) => ({
            product_id: item.product_id,
            unit_name: normalizeUnitName(item.unit_name),
            qty: Math.max(1, Math.trunc(toNumber(item.qty, 1))),
          })),
        },
      });
    }
    localStorage.removeItem(HOLD_STORAGE_KEY);
    await loadHeldSales();
    message.value = `Se subieron ${local.length} venta(s) en espera como pedidos.`;
  };

  const saveCurrentSaleAsHold = async () => {
    if (!cart.value.length) {
      message.value = "No hay productos para guardar en espera.";
      return;
    }

    await refreshCartPricing(true);

    const name = String(holdName.value || "").trim() || defaultHoldSaleName.value;
    const payloadItems = buildOrderPayloadItems(cart.value);

    if (!payloadItems.length) {
      message.value = "No hay productos válidos para guardar en pedido.";
      return;
    }

    try {
      await $fetch("/api/sales/hold", {
        method: "POST",
        body: {
          customer_id: customerId.value,
          payment_method: paymentMethod.value,
          items: payloadItems,
          notes: name,
        },
      });
      holdName.value = "";
      resetCurrentSale(false);
      await loadHeldSales();
      message.value = `Pedido guardado: ${name}.`;
    } catch (error: any) {
      message.value = error?.data?.statusMessage || error?.message || "No se pudo guardar el pedido.";
    }
  };

  const loadHeldSale = async (holdId: string) => {
    const selected = heldSales.value.find((sale) => sale.id === holdId);
    if (!selected) {
      message.value = "No se encontró la venta en espera.";
      return;
    }

    cart.value = cloneCart(selected.items);
    customerId.value =
      selected.customer_id && hasCustomer(selected.customer_id)
        ? selected.customer_id
        : null;
    paymentMethod.value = pickPaymentMethod(selected.payment_method);

    try {
      // Editing cancels the saved order (its stock is released) and loads it into the cart.
      await $fetch(`/api/sales/held/${holdId}/cancel`, { method: "POST", body: { reason: "Editado en el POS" } });
    } catch (err: any) {
      message.value = err?.data?.statusMessage || err?.message || "No se pudo abrir el pedido para edición.";
      return;
    }
    await loadHeldSales();

    await refreshCartPricing(true);
    message.value = `Pedido cargado: ${selected.name}.`;
  };

  const removeHeldSale = async (holdId: string) => {
    const selected = heldSales.value.find((sale) => sale.id === holdId);
    if (!selected) return;

    try {
      await $fetch(`/api/sales/held/${holdId}/cancel`, { method: "POST", body: { reason: "Cancelado desde el POS" } });
    } catch (err: any) {
      checkoutMessage.value = err?.data?.statusMessage || err?.message || "No se pudo cancelar el pedido.";
      return;
    }
    await loadHeldSales();
    checkoutMessage.value = "Pedido cancelado.";
  };

  const selectHeldSale = (holdId: string) => {
    const selected = heldSales.value.find((sale) => sale.id === holdId);
    if (!selected) return;
    selectedHeldSaleId.value = selected.id;
    checkoutPaymentMethod.value = pickPaymentMethod(selected.payment_method);
    checkoutMessage.value = "";
  };

  const chargeSelectedHeldSale = async () => {
    const selected = selectedHeldSale.value;
    if (!selected) {
      checkoutMessage.value = "Selecciona un pedido para cobrar.";
      return;
    }

    checkoutLoading.value = true;
    checkoutMessage.value = "";

    try {
      const paymentCode = paymentMethods.value.some(
        (method) => method.code === checkoutPaymentMethod.value,
      )
        ? checkoutPaymentMethod.value
        : selected.payment_method;

      const res = await $fetch<{ saleId: string | null }>(
        `/api/sales/held/${selected.id}/pay`,
        {
          method: "POST",
          body: {
            payment_method: paymentCode,
          },
        },
      );

      latestReceipt.value = {
        saleId: res?.saleId ? String(res.saleId) : null,
        holdName: selected.name,
        paidAt: nowIso(),
        paymentMethod: paymentCode,
        customerName: customerNameById(selected.customer_id),
        total: round2(heldSaleTotal(selected)),
        items: cloneCart(selected.items),
      };

      await reload();
      checkoutMessage.value = "Cobro registrado y recibo generado.";
    } catch (error: any) {
      checkoutMessage.value =
        error?.data?.statusMessage ||
        error?.message ||
        "No se pudo cobrar el pedido.";
    } finally {
      checkoutLoading.value = false;
    }
  };

  const editHeldSale = async (holdId: string) => {
    if (!holdId) return;
    await loadHeldSale(holdId);
    activeTab.value = "pos";
  };

  const editSelectedHeldSale = async () => {
    if (!selectedHeldSale.value) return;
    await editHeldSale(selectedHeldSale.value.id);
  };

  return {
    heldSales,
    holdName,
    selectedHeldSaleId,
    selectedHeldSale,
    heldSalesCount,
    checkoutPaymentMethod,
    checkoutMessage,
    checkoutMessageIsError,
    checkoutLoading,
    syncHeldSaleSelection,
    loadHeldSales,
    uploadLocalHeldSales,
    saveCurrentSaleAsHold,
    removeHeldSale,
    selectHeldSale,
    chargeSelectedHeldSale,
    editHeldSale,
    editSelectedHeldSale,
  };
};
