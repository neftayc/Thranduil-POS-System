import { ref, type Ref } from "vue";

import type { SalesCatalog } from "./catalog";

type CashDeps = {
  message: Ref<string>;
  paymentLabel: SalesCatalog["paymentLabel"];
};

// Minimal cash session control (F6-T6): open with an amount, close with the counted cash and show the difference.
export const useCashSession = ({ message, paymentLabel }: CashDeps) => {
  const cashSession = ref<{ expected: string } | null>(null);

  const loadCash = async () => {
    try {
      cashSession.value = (await $fetch<{ session: { expected: string } | null }>("/api/cash/current")).session;
    } catch {
      cashSession.value = null;
    }
  };

  // F7-T11: after closing, a one-line Z report: expected, counted, difference and the sales by payment method.
  const cashCloseSummary = async (id: string, difference?: string) => {
    try {
      const z = await $fetch<{ expected_amount: number; counted_amount: number; difference: number; sales_by_method: { method: string; total: number }[] }>(`/api/cash/${id}/report`);
      const methods = z.sales_by_method.map((m) => `${paymentLabel(m.method)} ${formatMoney(m.total)}`).join(", ");
      return `Caja cerrada. Esperado ${formatMoney(z.expected_amount)}, contado ${formatMoney(z.counted_amount)}, diferencia ${formatMoney(z.difference)}.${methods ? ` Ventas: ${methods}.` : ""}`;
    } catch {
      return `Caja cerrada. Diferencia: S/ ${difference}`;
    }
  };

  const toggleCash = async () => {
    const opening = !cashSession.value;
    const amount = window.prompt(opening ? "Monto inicial de la caja (S/)" : "Efectivo contado al cerrar (S/)");
    if (amount === null) return;
    try {
      const res = await $fetch<{ id: string; difference?: string }>(opening ? "/api/cash/open" : "/api/cash/close", {
        method: "POST",
        body: opening ? { opening_amount: amount } : { counted_amount: amount },
      });
      message.value = opening ? "Caja abierta." : await cashCloseSummary(res.id, res.difference);
    } catch (err) {
      message.value = (err as { data?: { statusMessage?: string } })?.data?.statusMessage || "No se pudo actualizar la caja.";
    }
    await loadCash();
  };

  return { cashSession, loadCash, toggleCash };
};
