import { computed, inject, provide, ref, watch, type InjectionKey } from "vue";

import { useCashSession } from "./sales/cash";
import { useSalesCatalog, type SalesPageData } from "./sales/catalog";
import { useHeldSales } from "./sales/heldSales";
import { useSalesHistory } from "./sales/history";
import { isErrorMessage, type SalesTab } from "./sales/model";
import { useProductSearch } from "./sales/productSearch";
import { useSaleCart } from "./sales/useSaleCart";

// State of the sales page (POS, orders to charge, history and reports), shared with its components (F9-T2).
export const useSalesPos = () => {
  const session = useSessionStore();
  const message = ref("");
  const activeTab = ref<SalesTab>("pos");
  const canUseManualDiscount = computed(() => session.can("sales.manual_discount"));
  const messageIsError = computed(() => isErrorMessage(message.value, ["ingresa", "sin stock"]));

  const catalog = useSalesCatalog();
  const { paymentLabel, pickPaymentMethod } = catalog;
  const reloadAll = () => Promise.all([loadData(), loadCash()]);

  const search = useProductSearch({
    products: catalog.products,
    activeTab,
    addToCart: (product) => sale.addToCart(product),
  });
  const sale = useSaleCart({
    message,
    catalog,
    canUseManualDiscount,
    query: search.query,
    focusProductSearch: search.focusProductSearch,
    reload: reloadAll,
  });
  const held = useHeldSales({ message, activeTab, catalog, sale, reload: () => loadData() });
  const history = useSalesHistory({ message, paymentLabel, reload: reloadAll });
  const { loadCash, ...cash } = useCashSession({ message, paymentLabel });

  const loadData = async () => {
    message.value = "";

    let conversions: any[] = [];
    let paymentData: any[] = [];
    let customerGroupData: any[] = [];
    let historyData: any[] = [];

    try {
      const data = await $fetch<SalesPageData>("/api/sales/page");

      catalog.products.value = data.products || [];
      conversions = Array.isArray(data.conversions) ? data.conversions : [];
      paymentData = Array.isArray(data.paymentMethods) ? data.paymentMethods : [];
      catalog.customers.value = data.customers || [];
      customerGroupData = Array.isArray(data.customerGroups)
        ? data.customerGroups
        : [];
      historyData = Array.isArray(data.salesHistory) ? data.salesHistory : [];
    } catch (err: any) {
      message.value =
        err?.data?.statusMessage || err?.message || "No se pudo cargar ventas.";
      return;
    }

    catalog.applyCatalog(conversions, paymentData, customerGroupData);
    sale.paymentMethod.value = pickPaymentMethod(sale.paymentMethod.value);
    held.checkoutPaymentMethod.value = pickPaymentMethod(held.checkoutPaymentMethod.value);

    history.salesHistory.value = historyData || [];

    try {
      await held.loadHeldSales();
    } catch (error: any) {
      held.heldSales.value = [];
      held.syncHeldSaleSelection();
      message.value =
        error?.data?.statusMessage ||
        error?.message ||
        "No se pudieron cargar los pedidos pendientes.";
    }
    sale.restoreDraftFromStorage();
    held.syncHeldSaleSelection();
    await sale.refreshCartPricing(true);
  };

  // F2 search, F4 save as order, F8 register the sale.
  const handlePosHotkeys = (event: KeyboardEvent) => {
    // With the confirmation open, the shortcuts must not reach the search or the cart behind it.
    if (activeTab.value !== "pos" || confirmingSale.value) return;
    if (event.key === "F2") {
      event.preventDefault();
      search.focusProductSearch();
      return;
    }
    if (event.key === "F4") {
      event.preventDefault();
      void held.saveCurrentSaleAsHold();
      return;
    }
    if (event.key === "F8") {
      event.preventDefault();
      askSaleConfirmation();
    }
  };

  // «Cobrar» and F8 open a confirmation with the total and the payment method; the sale is registered on confirm.
  const confirmingSale = ref(false);
  const askSaleConfirmation = () => {
    if (!sale.loading.value && !sale.pricingLoading.value && sale.cart.value.length) confirmingSale.value = true;
  };
  // The dialog stays open (button disabled) until the sale is registered, so a second click cannot reach the cart.
  const confirmSale = async () => {
    if (sale.loading.value) return;
    try {
      await sale.submitSale();
    } finally {
      confirmingSale.value = false;
    }
  };

  watch(sale.customerId, () => {
    void sale.refreshCartPricing(true);
  });

  watch(search.query, () => {
    search.activeProductIndex.value = 0;
  });

  watch(search.activeProductFilter, () => {
    search.activeProductIndex.value = 0;
  });

  watch(search.visibleProducts, (list) => {
    if (!list.length) {
      search.activeProductIndex.value = 0;
      return;
    }
    if (search.activeProductIndex.value >= list.length) {
      search.activeProductIndex.value = 0;
    }
  });

  watch(
    [sale.cart, sale.customerId, sale.paymentMethod],
    () => {
      sale.saveDraftToStorage();
    },
    { deep: true },
  );

  watch(held.selectedHeldSaleId, () => {
    const selected = held.selectedHeldSale.value;
    if (!selected) return;
    held.checkoutPaymentMethod.value = pickPaymentMethod(selected.payment_method);
  });

  watch(activeTab, (tab) => {
    if (tab === "reports") void history.loadSalesSummary();
    if (tab === "pos") {
      search.focusProductSearch();
    }
    if (tab !== "history" && history.showDetails.value) {
      history.closeDetails();
    }
  });

  return {
    confirmingSale,
    askSaleConfirmation,
    confirmSale,
    ...catalog,
    ...search,
    ...sale,
    ...held,
    ...history,
    ...cash,
    loadCash,
    message,
    messageIsError,
    activeTab,
    loadData,
    handlePosHotkeys,
  };
};

export type SalesPos = ReturnType<typeof useSalesPos>;

const SALES_POS_KEY: InjectionKey<SalesPos> = Symbol("sales-pos");

export const provideSalesPos = () => {
  const pos = useSalesPos();
  provide(SALES_POS_KEY, pos);
  return pos;
};

export const useSalesPosContext = () => {
  const pos = inject(SALES_POS_KEY);
  if (!pos) throw new Error("useSalesPosContext() needs provideSalesPos() in the sales page");
  return pos;
};
