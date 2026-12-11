// Excel import of the products screen: picks the best sheet and maps its rows to catalog products (F9-T5).
// The `xlsx` module is passed in, so it is only loaded when importing (ExcelImportDialog).
import type * as Xlsx from "xlsx";

import { cleanSku, normalizeKey, resolveUnitCode, type UnitOption } from "./model";

const normalizeRowKeys = (row: Record<string, any>) => {
  const mapped: Record<string, any> = {};
  Object.entries(row || {}).forEach(([key, value]) => {
    mapped[normalizeKey(key)] = value;
  });
  return mapped;
};

const pickField = (row: Record<string, any>, aliases: string[]) => {
  for (const alias of aliases) {
    const key = normalizeKey(alias);
    if (Object.prototype.hasOwnProperty.call(row, key)) {
      const value = row[key];
      if (
        value !== null &&
        value !== undefined &&
        String(value).trim() !== ""
      ) {
        return value;
      }
    }
  }

  return "";
};

const parseNumeric = (input: any) => {
  if (typeof input === "number") return Number.isFinite(input) ? input : 0;
  const raw = String(input || "").trim();
  if (!raw) return 0;

  const compact = raw.replace(/\s+/g, "");
  if (/^-?\d{1,3}(\.\d{3})*(,\d+)?$/.test(compact)) {
    return Number(compact.replace(/\./g, "").replace(",", ".")) || 0;
  }
  if (/^-?\d{1,3}(,\d{3})*(\.\d+)?$/.test(compact)) {
    return Number(compact.replace(/,/g, "")) || 0;
  }
  return Number(compact.replace(",", ".")) || 0;
};

const scoreSheet = (rows: any[]) => {
  if (!rows.length) return -1;
  const keys = Object.keys(rows[0]).map(normalizeKey);

  let score = 0;
  if (
    keys.some((k) => ["nombre_del_elemento", "nombre", "producto"].includes(k))
  )
    score += 60;
  if (keys.some((k) => ["id_de_articulo", "codigo", "sku"].includes(k)))
    score += 20;
  if (keys.some((k) => ["count", "stock", "cantidad", "stok"].includes(k)))
    score += 10;
  if (
    keys.some((k) =>
      ["precio_de_venta_sugerido", "precio_venta", "precio"].includes(k),
    )
  )
    score += 10;

  return score;
};

export const selectBestSheetRows = (XLSX: typeof Xlsx, workbook: Xlsx.WorkBook) => {
  let bestRows: any[] = [];
  let bestSheetName = "";
  let bestScore = -1;

  workbook.SheetNames.forEach((sheetName) => {
    const sheet = workbook.Sheets[sheetName];
    if (!sheet) return;
    const rows: any[] = XLSX.utils.sheet_to_json(sheet, { defval: "" });
    const score = scoreSheet(rows);
    if (score > bestScore) {
      bestRows = rows;
      bestSheetName = sheetName;
      bestScore = score;
    }
  });

  return { rows: bestRows, sheetName: bestSheetName, score: bestScore };
};

const makeAutoSku = (name: string, index: number) => {
  const base = String(name || "")
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "")
    .slice(0, 8);
  return `AUTO-${base || "ITEM"}-${String(index + 1).padStart(4, "0")}`;
};

export const rowsToProducts = (rows: any[], units: UnitOption[]) =>
  rows
    .map((row, index) => {
      const mapped = normalizeRowKeys(row);
      const rawSku = String(
        pickField(mapped, [
          "id de articulo",
          "codigo",
          "sku",
          "id articulo",
        ]) || "",
      );
      const sku =
        cleanSku(rawSku) ||
        makeAutoSku(
          String(
            pickField(mapped, [
              "nombre del elemento",
              "nombre",
              "producto",
            ]) || "",
          ),
          index,
        );

      const name = String(
        pickField(mapped, ["nombre del elemento", "nombre", "producto"]) ||
          "",
      ).trim();

      const salePrice = pickField(mapped, [
        "precio de venta sugerido",
        "precio_venta",
        "precio de venta",
        "precio",
      ]);
      const avgCost = pickField(mapped, [
        "precio por unidad",
        "costo unitario",
        "costo",
        "costo promedio",
      ]);
      const stock = pickField(mapped, [
        "stock",
        "stok",
        "#",
        "cantidad",
        "count",
      ]);
      const minStock = pickField(mapped, [
        "min_stock",
        "stock minimo",
        "minimo",
      ]);
      const rawUnit = String(
        pickField(mapped, ["unidad de venta", "unidad medida", "unidad"]) ||
          "unidad",
      ).trim();
      const brand = String(
        pickField(mapped, ["marca", "brand"]) || "",
      ).trim();
      const categoryName = String(
        pickField(mapped, ["tipo", "categoria", "product_type", "category_name"]) || "",
      ).trim();
      const barcode = String(
        pickField(mapped, ["barcode", "codigo barras", "codigo_de_barras"]) ||
          "",
      ).trim();

      return {
        sku,
        name,
        unit: resolveUnitCode(units, rawUnit || "unidad"),
        brand,
        category_name: categoryName,
        barcode,
        sale_price: parseNumeric(salePrice),
        stock_on_hand: parseNumeric(stock),
        avg_cost: parseNumeric(avgCost),
        min_stock: parseNumeric(minStock),
        active: true,
      };
    })
    .filter((row) => row.name);
