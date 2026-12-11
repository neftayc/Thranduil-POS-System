import { computed, nextTick, ref, type ComputedRef, type Ref } from "vue";

import type { SalesCatalog } from "./catalog";
import {
  DRAFT_STORAGE_KEY,
  cloneCart,
  normalizeCartItem,
  normalizePaymentCode,
  normalizeUnitName,
  nowIso,
  round2,
  round4,
  type CartItem,
  type SaleReceipt,
  type SaleSubmitResult,
} from "./model";
import { useCartPricing } from "./pricing";

type CartDeps = {
  message: Ref<string>;
  catalog: SalesCatalog;
  canUseManualDiscount: ComputedRef<boolean>;
  query: Ref<string>;
  focusProductSearch: () => void;
  // Reloads the page data and the cash session after a sale.
  reload: () => Promise<unknown>;
};

// Current POS sale: lines, quantities, manual prices, draft and registration.
export const useSaleCart = ({ message, catalog, canUseManualDiscount, query, focusProductSearch, reload }: CartDeps) => {
  const { paymentMethods, getProductById, getFactor, getStock, pickPaymentMethod, hasCustomer, customerNameById } = catalog;

  const cart = ref<CartItem[]>([]);
  const customerId = ref<string | null>(null);
  const paymentMethod = ref("efectivo");
  const editingPriceIndex = ref<number | null>(null);
  const latestReceipt = ref<SaleReceipt | null>(null);
  const loading = ref(false);
  const saleRequestId = ref(crypto.randomUUID());

  const { pricingLoading, recomputeLineFinalPrice, resolveItemPricing, refreshCartPricing } = useCartPricing({
    cart,
    customerId,
    message,
    catalog,
    canUseManualDiscount,
  });

  const total = computed(() =>
    cart.value.reduce(
      (sum, item) => sum + toNumber(item.qty, 0) * toNumber(item.price_unit, 0),
      0,
    ),
  );

  const saveDraftToStorage = () => {
    if (!process.client) return;
    if (!cart.value.length) {
      localStorage.removeItem(DRAFT_STORAGE_KEY);
      return;
    }

    const payload = {
      customer_id: customerId.value,
      payment_method: paymentMethod.value,
      items: cloneCart(cart.value),
    };
    localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(payload));
  };

  const restoreDraftFromStorage = () => {
    if (!process.client) return;
    try {
      const raw = localStorage.getItem(DRAFT_STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed?.items) || !parsed.items.length) return;

      cart.value = parsed.items.map((item: any) => normalizeCartItem(item));
      customerId.value =
        parsed?.customer_id && hasCustomer(parsed.customer_id)
          ? parsed.customer_id
          : null;
      paymentMethod.value = pickPaymentMethod(
        normalizePaymentCode(parsed?.payment_method || "efectivo"),
      );
    } catch {
      localStorage.removeItem(DRAFT_STORAGE_KEY);
    }
  };

  const resetCurrentSale = (notify = true) => {
    cart.value = [];
    customerId.value = null;
    paymentMethod.value = paymentMethods.value[0]?.code || "efectivo";
    if (process.client) {
      localStorage.removeItem(DRAFT_STORAGE_KEY);
    }
    if (notify) {
      message.value = "Carrito reiniciado.";
    }
  };

  const removeFromCart = (index: number) => {
    cart.value.splice(index, 1);
  };

  const onCartQtyChange = async (item: CartItem, index?: number) => {
    item.qty = Math.max(1, Math.trunc(toNumber(item.qty, 1)));
    await resolveItemPricing(item, index, true);
  };

  const addToCart = (product: any) => {
    message.value = "";
    const unitName = normalizeUnitName(product.unit || "unidad");
    const existingIndex = cart.value.findIndex(
      (item) => item.product_id === product.id && item.unit_name === unitName,
    );

    if (existingIndex >= 0) {
      cart.value[existingIndex].qty += 1;
      query.value = "";
      void onCartQtyChange(cart.value[existingIndex], existingIndex);
      focusProductSearch();
      return;
    }

    if (toNumber(product.stock_on_hand, 0) <= 0) {
      message.value = "Producto sin stock disponible.";
      return;
    }

    const factor = getFactor(product.id, unitName);
    const item: CartItem = {
      product_id: product.id,
      name: product.name,
      sku: product.sku || null,
      unit_name: unitName,
      factor_to_base: factor,
      qty: 1,
      auto_price_unit: round4(toNumber(product.sale_price, 0) * factor),
      price_unit: round4(toNumber(product.sale_price, 0) * factor),
      pricing_source: "base",
      pricing_detail: { source: "base" },
      manual_discount_pct: 0,
      manual_discount_amount: 0,
      manual_discount_reason: "",
      manual_price_override: null,
    };

    cart.value.push(item);
    query.value = "";
    void resolveItemPricing(item, cart.value.length - 1, true);
    focusProductSearch();
  };

  const incrementItemQty = async (item: CartItem, index: number) => {
    item.qty = Math.max(1, Math.trunc(toNumber(item.qty, 1))) + 1;
    await onCartQtyChange(item, index);
  };

  const decrementItemQty = async (item: CartItem, index: number) => {
    const current = Math.max(1, Math.trunc(toNumber(item.qty, 1)));
    if (current <= 1) {
      removeFromCart(index);
      return;
    }
    item.qty = current - 1;
    await onCartQtyChange(item, index);
  };

  // Not wired to the screen yet (unit selector per line, F9-T2 CartLine).
  const onCartUnitChange = async (item: CartItem, index: number) => {
    const product = getProductById(item.product_id);
    if (!product) return;

    item.unit_name = normalizeUnitName(
      item.unit_name || product.unit || "unidad",
    );

    const duplicateIndex = cart.value.findIndex(
      (line, lineIndex) =>
        lineIndex !== index &&
        line.product_id === item.product_id &&
        line.unit_name === item.unit_name,
    );

    if (duplicateIndex >= 0) {
      cart.value[duplicateIndex].qty += toNumber(item.qty, 0);
      cart.value.splice(index, 1);
      const targetIndex =
        duplicateIndex > index ? duplicateIndex - 1 : duplicateIndex;
      await onCartQtyChange(cart.value[targetIndex], targetIndex);
      return;
    }

    item.factor_to_base = getFactor(item.product_id, item.unit_name);
    await onCartQtyChange(item, index);
  };

  // Not wired to the screen yet (manual discount per line, F9-T2 CartLine).
  const onManualDiscountChange = (item: CartItem) => {
    if (!canUseManualDiscount.value) return;
    item.manual_price_override = null;
    item.manual_discount_pct = Math.max(0, toNumber(item.manual_discount_pct, 0));
    item.manual_discount_amount = Math.max(
      0,
      toNumber(item.manual_discount_amount, 0),
    );
    recomputeLineFinalPrice(item, false);
  };

  const onManualUnitPriceChange = (item: CartItem) => {
    item.manual_discount_pct = 0;
    item.manual_discount_amount = 0;
    item.manual_price_override = round4(
      Math.max(0, toNumber(item.price_unit, item.auto_price_unit)),
    );
    recomputeLineFinalPrice(item, false);
    if (
      Math.abs(toNumber(item.price_unit, 0) - toNumber(item.auto_price_unit, 0)) >
        0.0001 &&
      !item.manual_discount_reason
    ) {
      item.manual_discount_reason = "Precio manual de pedido";
    }
  };

  const startEditingPrice = async (index: number) => {
    if (!canUseManualDiscount.value) return;
    editingPriceIndex.value = index;
    await nextTick();
    if (!process.client) return;
    const input = document.getElementById(
      `price-input-${index}`,
    ) as HTMLInputElement | null;
    input?.focus();
    input?.select();
  };

  const stopEditingPrice = (item: CartItem) => {
    onManualUnitPriceChange(item);
    editingPriceIndex.value = null;
  };

  // Not wired to the screen yet: the receipt is kept for the ticket panel (F9-T2 PosTicketPanel).
  const printLatestReceipt = () => {
    if (!process.client || !latestReceipt.value) return;
    window.print();
  };

  const submitSale = async (): Promise<SaleSubmitResult> => {
    message.value = "";
    loading.value = true;
    try {
      await refreshCartPricing(true);

      const activeItems = cart.value.filter(
        (item) => item.product_id && toNumber(item.qty, 0) > 0,
      );
      if (!activeItems.length) {
        message.value = "Agrega productos al carrito.";
        return { ok: false, saleId: null, error: message.value };
      }

      // A discount or a manual price needs a reason; it is filled in rather than blocking the sale.
      for (const item of activeItems) {
        const hasDiscount =
          toNumber(item.manual_discount_pct, 0) > 0 ||
          toNumber(item.manual_discount_amount, 0) > 0;
        const hasManualPriceChange =
          Math.abs(
            toNumber(item.price_unit, 0) - toNumber(item.auto_price_unit, 0),
          ) > 0.0001;
        if (
          (hasDiscount || hasManualPriceChange) &&
          !String(item.manual_discount_reason || "").trim()
        ) {
          item.manual_discount_reason =
            item.manual_discount_reason || "Ajuste manual";
        }
      }

      const byProduct: Record<string, number> = {};
      for (const item of activeItems) {
        const factor = Math.max(toNumber(item.factor_to_base, 1), 0.000001);
        byProduct[item.product_id] =
          (byProduct[item.product_id] || 0) +
          Math.max(1, Math.trunc(toNumber(item.qty, 1))) * factor;
      }

      for (const [productId, qtyBase] of Object.entries(byProduct)) {
        if (qtyBase > getStock(productId)) {
          const product = getProductById(productId);
          message.value = `Stock insuficiente para ${product?.name || "un producto"}.`;
          return { ok: false, saleId: null, error: message.value };
        }
      }

      const cleaned = activeItems.map((item) => ({
        product_id: item.product_id,
        qty: Math.max(1, Math.trunc(toNumber(item.qty, 1))),
        unit_name: normalizeUnitName(item.unit_name),
        price_unit: round4(item.price_unit),
        manual_discount_pct: round4(item.manual_discount_pct),
        manual_discount_amount: round4(item.manual_discount_amount),
        manual_discount_reason:
          String(item.manual_discount_reason || "").trim() || null,
      }));

      const res = await $fetch<{ saleId: string | null }>(
        "/api/sales/create-sale",
        {
          method: "POST",
          body: {
            client_request_id: saleRequestId.value,
            customer_id: customerId.value,
            payment_method: paymentMethod.value,
            items: cleaned,
          },
        },
      );

      const saleId = res?.saleId ? String(res.saleId) : null;
      // A lost response is retried with the same id and returns the same sale; a new sale gets a new one (SV14).
      saleRequestId.value = crypto.randomUUID();
      latestReceipt.value = {
        saleId,
        holdName: "Venta inmediata",
        paidAt: nowIso(),
        paymentMethod: paymentMethod.value,
        customerName: customerNameById(customerId.value),
        total: round2(total.value),
        items: cloneCart(activeItems),
      };

      message.value = "Venta registrada correctamente.";
      cart.value = [];
      customerId.value = null;
      paymentMethod.value = paymentMethods.value[0]?.code || "efectivo";
      if (process.client) {
        localStorage.removeItem(DRAFT_STORAGE_KEY);
      }
      await reload();
      focusProductSearch();
      return { ok: true, saleId, error: null };
    } catch (err: any) {
      message.value =
        err?.data?.statusMessage ||
        err?.message ||
        "No se pudo registrar la venta.";
      return { ok: false, saleId: null, error: message.value };
    } finally {
      loading.value = false;
    }
  };

  return {
    cart,
    customerId,
    paymentMethod,
    editingPriceIndex,
    latestReceipt,
    loading,
    pricingLoading,
    total,
    refreshCartPricing,
    saveDraftToStorage,
    restoreDraftFromStorage,
    resetCurrentSale,
    addToCart,
    removeFromCart,
    onCartQtyChange,
    incrementItemQty,
    decrementItemQty,
    onCartUnitChange,
    onManualDiscountChange,
    startEditingPrice,
    stopEditingPrice,
    printLatestReceipt,
    submitSale,
  };
};

export type SaleCart = ReturnType<typeof useSaleCart>;
