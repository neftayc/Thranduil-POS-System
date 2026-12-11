import { ref, type ComputedRef, type Ref } from "vue";

import type { SalesCatalog } from "./catalog";
import { normalizeUnitName, round4, type CartItem } from "./model";

// R10 as the pricing routes answer it (amounts as numeric strings).
type LinePricing = { unit_name?: string; factor?: string; price_uom?: string; source?: string };

type PricingDeps = {
  cart: Ref<CartItem[]>;
  customerId: Ref<string | null>;
  message: Ref<string>;
  catalog: SalesCatalog;
  canUseManualDiscount: ComputedRef<boolean>;
};

// Automatic price, stock limit and manual price of each cart line.
export const useCartPricing = ({ cart, customerId, message, catalog, canUseManualDiscount }: PricingDeps) => {
  const { getProductById, getFactor } = catalog;
  const pricingLoading = ref(false);

  const getReservedBaseQty = (productId: string, ignoreItem?: CartItem) =>
    cart.value.reduce((sum, item) => {
      if (item.product_id !== productId || item === ignoreItem) return sum;
      return sum + toNumber(item.qty, 0) * toNumber(item.factor_to_base, 1);
    }, 0);

  const normalizeQtyByStock = (
    item: CartItem,
    index?: number,
    silent = false,
  ) => {
    const product = getProductById(item.product_id);
    if (!product) return false;

    item.qty = Math.max(1, Math.trunc(toNumber(item.qty, 1)));
    const factor = Math.max(toNumber(item.factor_to_base, 1), 0.000001);
    const reserved = getReservedBaseQty(item.product_id, item);
    const maxQty = Math.floor(
      (toNumber(product.stock_on_hand, 0) - reserved) / factor,
    );

    if (maxQty <= 0) {
      if (typeof index === "number") {
        cart.value.splice(index, 1);
      } else {
        item.qty = 0;
      }
      if (!silent) message.value = "Sin stock disponible para esa presentación.";
      return false;
    }

    if (item.qty > maxQty) {
      item.qty = maxQty;
      if (!silent) message.value = "Cantidad ajustada por stock disponible.";
    }

    return true;
  };

  const recomputeLineFinalPrice = (item: CartItem, silent = false) => {
    const autoPrice = round4(item.auto_price_unit);
    item.auto_price_unit = autoPrice;

    if (!canUseManualDiscount.value) {
      item.manual_discount_pct = 0;
      item.manual_discount_amount = 0;
      item.manual_discount_reason = "";
      item.manual_price_override = null;
      item.price_unit = autoPrice;
      return;
    }

    const discountPct = Math.min(
      100,
      Math.max(0, toNumber(item.manual_discount_pct, 0)),
    );
    item.manual_discount_pct = discountPct;

    const baseAfterPct = round4(autoPrice * (1 - discountPct / 100));
    let discountAmount = Math.max(0, toNumber(item.manual_discount_amount, 0));
    if (discountAmount > baseAfterPct) {
      discountAmount = baseAfterPct;
      if (!silent) {
        message.value =
          "El descuento en monto fue ajustado para no dejar precio negativo.";
      }
    }
    item.manual_discount_amount = round4(discountAmount);

    const manualOverride =
      item.manual_price_override === null ||
      typeof item.manual_price_override === "undefined"
        ? null
        : Math.max(0, round4(item.manual_price_override));

    if (manualOverride !== null) {
      item.manual_price_override = manualOverride;
      item.price_unit = manualOverride;
    } else {
      item.price_unit = round4(baseAfterPct - item.manual_discount_amount);
    }

    if (
      item.manual_discount_pct === 0 &&
      item.manual_discount_amount === 0 &&
      (item.manual_price_override === null ||
        Math.abs(item.price_unit - autoPrice) <= 0.0001)
    ) {
      item.manual_price_override = null;
      item.manual_discount_reason = "";
    }
  };

  const applyFallbackPricing = (item: CartItem, product: any) => {
    const factor = getFactor(item.product_id, item.unit_name);
    item.factor_to_base = factor;
    item.auto_price_unit = round4(toNumber(product.sale_price, 0) * factor);
    item.pricing_source = "base";
    item.pricing_detail = { source: "base", factor };
    recomputeLineFinalPrice(item, true);
  };

  // Line as the pricing routes take it; the quantity is normalized to a whole number of at least 1.
  const pricingLine = (item: CartItem) => {
    item.qty = Math.max(1, Math.trunc(toNumber(item.qty, 1)));
    return {
      product_id: item.product_id,
      unit_name: normalizeUnitName(item.unit_name),
      qty_uom: item.qty,
    };
  };

  const applyPricing = (
    item: CartItem,
    pricing: LinePricing,
    index: number | undefined,
    silent: boolean,
  ) => {
    const resolvedUnit = normalizeUnitName(pricing.unit_name || item.unit_name);
    item.unit_name = resolvedUnit;
    item.factor_to_base = Math.max(
      toNumber(pricing.factor, getFactor(item.product_id, resolvedUnit)),
      0.000001,
    );
    item.auto_price_unit = round4(pricing.price_uom);
    item.pricing_source = String(pricing.source || "base");
    item.pricing_detail = pricing;

    if (!normalizeQtyByStock(item, index, silent)) {
      return;
    }
    recomputeLineFinalPrice(item, silent);
  };

  const resolveItemPricing = async (
    item: CartItem,
    index?: number,
    silent = true,
  ) => {
    const product = getProductById(item.product_id);
    if (!product) return;

    try {
      const res = await $fetch<{ pricing: LinePricing }>("/api/sales/resolve-pricing", {
        method: "POST",
        body: { ...pricingLine(item), customer_id: customerId.value },
      });
      applyPricing(item, res?.pricing || {}, index, silent);
    } catch (err: any) {
      applyFallbackPricing(item, product);
      if (!normalizeQtyByStock(item, index, true)) {
        return;
      }
      if (!silent) {
        message.value =
          String(err?.data?.statusMessage || err?.message || "") ||
          "No se pudo resolver precio automático del producto.";
      }
    }
  };

  // Reprices the whole cart in one request (F4-T9). If the batch fails (for example one line with a unit the product
  // no longer has), each line is priced on its own, so only the bad line falls back to the base price.
  const refreshCartPricing = async (silent = true) => {
    if (!cart.value.length) return;
    pricingLoading.value = true;
    try {
      const items = [...cart.value];
      const pricing = await $fetch<{ pricing: LinePricing[] }>("/api/pricing/resolve-batch", {
        method: "POST",
        body: { lines: items.map(pricingLine), customer_id: customerId.value },
      }).then((res) => res?.pricing ?? [], () => []);
      for (const [i, item] of items.entries()) {
        const index = cart.value.indexOf(item);
        if (index < 0) continue;
        if (pricing[i]) applyPricing(item, pricing[i], index, silent);
        else await resolveItemPricing(item, index, silent);
      }
    } finally {
      pricingLoading.value = false;
    }
  };

  return { pricingLoading, recomputeLineFinalPrice, resolveItemPricing, refreshCartPricing };
};
