import { computed, ref, type Ref } from "vue";

import type { SalesCatalog } from "./catalog";
import { formatUnitLabel } from "./model";

type HistoryDeps = {
  message: Ref<string>;
  paymentLabel: SalesCatalog["paymentLabel"];
  // Reloads the page data and the cash session after a void or a return.
  reload: () => Promise<unknown>;
};

// F7-T5: the «Reportes» tab reads the server summary of today's sales, not the 50 loaded in the history.
type SalesSummary = { salesCount: number; revenue: number; avgTicket: number; byMethod: { code: string; count: number; total: number }[]; topProducts: { name: string; qty: number; total: number }[] };

// Minimal void and full return from the history (F6-T9); partial returns go through the API until Phase 9.
type HistorySale = { id: string; payment_method?: string | null; sale_items?: { id: string; qty_uom?: number | null; qty?: number }[] };

// Recent sales, their detail, void and return, and the period summary of the «Reportes» tab.
export const useSalesHistory = ({ message, paymentLabel, reload }: HistoryDeps) => {
  const salesHistory = ref<any[]>([]);
  const showDetails = ref(false);
  const selectedSale = ref<any>(null);
  const salesSummary = ref<SalesSummary | null>(null);

  const totalSalesCount = computed(() => salesHistory.value.length);

  // Number of lines (rows) per sale, not the sum of their quantities.
  const totalItemsSold = computed(() =>
    salesHistory.value.reduce((acc, sale) => acc + (sale.sale_items?.length || 0), 0),
  );

  const totalRevenue = computed(() =>
    salesHistory.value.reduce((acc, sale) => acc + toNumber(sale.total, 0), 0),
  );

  const loadSalesSummary = async () => {
    try {
      salesSummary.value = await $fetch<SalesSummary>("/api/reports/sales-summary");
    } catch {
      salesSummary.value = null;
    }
  };
  const summaryByMethod = computed(() =>
    (salesSummary.value?.byMethod || []).map((row) => ({ ...row, label: paymentLabel(row.code), total: toNumber(row.total, 0) })),
  );
  const summaryTopProducts = computed(() =>
    (salesSummary.value?.topProducts || []).map((row) => ({ ...row, qty: toNumber(row.qty, 0), total: toNumber(row.total, 0) })),
  );

  const openDetails = (sale: any) => {
    selectedSale.value = sale;
    showDetails.value = true;
  };

  const closeDetails = () => {
    showDetails.value = false;
    selectedSale.value = null;
  };

  const formatHistoryQty = (item: any) => {
    const val = item.qty || item.qty_uom || 0;
    return toNumber(val).toFixed(2);
  };

  const formatHistoryUnit = (item: any) => {
    const u = item.unit_name || item.unit || "unidad";
    return formatUnitLabel(u);
  };

  const formatHistoryPrice = (item: any) => {
    const val = item.price_unit_uom || item.price_unit || 0;
    return formatMoney(val);
  };

  const reverseSale = async (sale: HistorySale, kind: "void" | "return") => {
    const reason = window.prompt(kind === "void" ? "Motivo de la anulación" : "Motivo de la devolución");
    if (!reason?.trim()) return;
    try {
      await $fetch(`/api/sales/${sale.id}/${kind}`, {
        method: "POST",
        body:
          kind === "void"
            ? { reason }
            : {
                reason,
                refund_method: sale.payment_method || "efectivo",
                client_request_id: crypto.randomUUID(),
                items: (sale.sale_items || []).map((item) => ({ sale_item_id: item.id, qty: item.qty_uom ?? item.qty })),
              },
      });
      message.value = kind === "void" ? "Venta anulada." : "Devolución registrada.";
      await reload();
    } catch (err) {
      message.value = (err as { data?: { statusMessage?: string } })?.data?.statusMessage || "No se pudo completar la operación.";
    }
  };

  return {
    salesHistory,
    showDetails,
    selectedSale,
    salesSummary,
    totalSalesCount,
    totalItemsSold,
    totalRevenue,
    loadSalesSummary,
    summaryByMethod,
    summaryTopProducts,
    openDetails,
    closeDetails,
    formatHistoryQty,
    formatHistoryUnit,
    formatHistoryPrice,
    reverseSale,
  };
};
