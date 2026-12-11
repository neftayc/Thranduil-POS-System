// POS cart lines and held orders: types and pure helpers shared by the sales composables (F9-T2).

export type CartItem = {
  product_id: string;
  name: string;
  sku: string | null;
  unit_name: string;
  factor_to_base: number;
  qty: number;
  auto_price_unit: number;
  price_unit: number;
  pricing_source: string;
  pricing_detail: Record<string, any>;
  manual_discount_pct: number;
  manual_discount_amount: number;
  manual_discount_reason: string;
  manual_price_override: number | null;
};

export type HeldSale = {
  id: string;
  name: string;
  order_code: string | null;
  created_at: string;
  updated_at: string;
  customer_id: string | null;
  payment_method: string;
  items: CartItem[];
};

export type SaleSubmitResult = {
  ok: boolean;
  saleId: string | null;
  error: string | null;
};

export type SaleReceipt = {
  saleId: string | null;
  holdName: string;
  paidAt: string;
  paymentMethod: string;
  customerName: string;
  total: number;
  items: CartItem[];
};

export type SalesTab = "pos" | "checkout" | "history" | "reports";

export type UomOption = { unit_name: string; factor_to_base: number };

export const HOLD_STORAGE_KEY = "papeleria_pos_hold_sales_v1";
export const DRAFT_STORAGE_KEY = "papeleria_pos_draft_v1";

export const round4 = (value: any) => Number(toNumber(value, 0).toFixed(4));
export const round2 = (value: any) => Number(toNumber(value, 0).toFixed(2));
const newLocalId = () =>
  `${Date.now()}-${Math.random().toString(16).slice(2, 10)}`;
export const nowIso = () => new Date().toISOString();

export const normalizeUnitName = (value: string) =>
  String(value || "")
    .toLowerCase()
    .trim();
export const normalizePaymentCode = (value: string) =>
  String(value || "")
    .toLowerCase()
    .trim();

export const heldSaleTotal = (sale: HeldSale) =>
  sale.items.reduce(
    (sum, item) => sum + toNumber(item.qty, 0) * toNumber(item.price_unit, 0),
    0,
  );

export const normalizeCartItem = (item: any): CartItem => ({
  product_id: String(item?.product_id || ""),
  name: String(item?.name || ""),
  sku: item?.sku ? String(item.sku) : null,
  unit_name: normalizeUnitName(item?.unit_name || "unidad"),
  factor_to_base: Math.max(toNumber(item?.factor_to_base, 1), 0.000001),
  qty: Math.max(1, Math.trunc(toNumber(item?.qty, 1))),
  auto_price_unit: round4(item?.auto_price_unit),
  price_unit: round4(item?.price_unit),
  pricing_source: String(item?.pricing_source || "base"),
  pricing_detail:
    typeof item?.pricing_detail === "object" && item?.pricing_detail
      ? item.pricing_detail
      : {},
  manual_discount_pct: Math.max(0, round4(item?.manual_discount_pct)),
  manual_discount_amount: Math.max(0, round4(item?.manual_discount_amount)),
  manual_discount_reason: String(item?.manual_discount_reason || ""),
  manual_price_override:
    item?.manual_price_override === null ||
    typeof item?.manual_price_override === "undefined"
      ? null
      : Math.max(0, round4(item?.manual_price_override)),
});

export const cloneCart = (items: CartItem[]) =>
  items.map((item) => normalizeCartItem(item));

const mapDbOrderItem = (item: any): CartItem => ({
  product_id: String(item?.product_id || ""),
  name: String(item?.products?.name || "Producto"),
  sku: item?.products?.sku ? String(item.products.sku) : null,
  unit_name: normalizeUnitName(item?.unit_name || "unidad"),
  factor_to_base: Math.max(toNumber(item?.factor_to_base, 1), 0.000001),
  qty: Math.max(1, Math.trunc(toNumber(item?.qty_uom, 1))),
  auto_price_unit: round4(item?.auto_price_unit),
  price_unit: round4(item?.price_unit_uom),
  pricing_source: String(item?.pricing_source || "pedido"),
  pricing_detail:
    typeof item?.pricing_detail === "object" && item?.pricing_detail
      ? item.pricing_detail
      : {},
  manual_discount_pct: 0,
  manual_discount_amount: 0,
  manual_discount_reason: "",
  manual_price_override: null,
});

export const mapDbOrder = (row: any): HeldSale => {
  const orderCode = row?.order_code ? String(row.order_code) : null;
  const notes = String(row?.notes || "").trim();
  return {
    id: String(row?.id || newLocalId()),
    name: notes || orderCode || "Pedido",
    order_code: orderCode,
    created_at: String(row?.created_at || nowIso()),
    updated_at: String(row?.updated_at || nowIso()),
    customer_id: row?.customer_id ? String(row.customer_id) : null,
    payment_method: normalizePaymentCode(row?.payment_method || "efectivo"),
    items: Array.isArray(row?.sales_order_items)
      ? row.sales_order_items.map((item: any) => mapDbOrderItem(item))
      : [],
  };
};

export const formatUnitLabel = (value: string) => {
  const unit = String(value || "").trim();
  return unit ? unit.charAt(0).toUpperCase() + unit.slice(1) : "Unidad";
};

export const defaultPaymentMethods = () => [
  { code: "efectivo", label: "Efectivo" },
  { code: "yape", label: "Yape" },
  { code: "plin", label: "Plin" },
  { code: "transferencia", label: "Transferencia" },
  { code: "tarjeta", label: "Tarjeta" },
];

export const defaultCustomerGroups = () => [
  { code: "minorista", label: "Minorista" },
  { code: "mayorista", label: "Mayorista" },
  { code: "institucional", label: "Institucional" },
];

// Words that mark a POS message as an error (red) instead of a success (green).
const ERROR_WORDS = [
  "no se pudo",
  "error",
  "insuficiente",
  "stock",
  "invál",
  "inval",
  "motivo",
];
export const isErrorMessage = (value: string, extra: string[] = []) => {
  const text = String(value || "").toLowerCase();
  return [...ERROR_WORDS, ...extra].some((part) => text.includes(part));
};

export const parseRouteTab = (value: unknown): SalesTab => {
  const normalized = String(value || "")
    .toLowerCase()
    .trim();

  if (normalized === "checkout" || normalized === "pedidos") return "checkout";
  if (normalized === "history" || normalized === "historial") return "history";
  if (normalized === "reports" || normalized === "reportes") return "reports";
  return "pos";
};
