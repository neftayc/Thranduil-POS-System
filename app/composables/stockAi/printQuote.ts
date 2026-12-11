import { factorForUnit, formatUnits } from './common'
import type { QuoteItem } from './quoteTypes'

const escapeHtml = (value: unknown) =>
  String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')

// Opens the printable product list of a quote; false when the browser blocks the window (F9-T9).
export const printQuoteProducts = (items: QuoteItem[]) => {
  const rows = items
    .map((item, index) => {
      const brand = item.brand || 'Sin marca'
      const unitFactor = factorForUnit(item, item.unit_name)
      const unitLabel = `${item.unit_name} (x${formatUnits(unitFactor)})`
      return `
        <tr>
          <td>${escapeHtml(index + 1)}</td>
          <td>${escapeHtml(item.name)}</td>
          <td>${escapeHtml(brand)}</td>
          <td>${escapeHtml(formatUnits(item.qty))}</td>
          <td>${escapeHtml(unitLabel)}</td>
        </tr>
      `
    })
    .join('')

  const html = `
    <html>
      <head>
        <meta charset="utf-8" />
        <title>Listado de productos</title>
        <style>
          body {
            font-family: Arial, sans-serif;
            padding: 24px;
            color: #0f172a;
          }
          h1 {
            margin: 0 0 10px;
            font-size: 22px;
          }
          p {
            margin: 0 0 6px;
            color: #334155;
            font-size: 13px;
          }
          table {
            width: 100%;
            border-collapse: collapse;
            margin-top: 14px;
            font-size: 12px;
          }
          th, td {
            border: 1px solid #cbd5e1;
            padding: 8px;
            text-align: left;
          }
          th {
            background: #f1f5f9;
            font-weight: 700;
          }
        </style>
      </head>
      <body>
        <h1>Listado de productos</h1>

        <table>
          <thead>
            <tr>
              <th>#</th>
              <th>Producto</th>
              <th>Marca</th>
              <th>Cantidad</th>
              <th>Unidad</th>
            </tr>
          </thead>
          <tbody>
            ${rows}
          </tbody>
        </table>
      </body>
    </html>
  `

  const printWindow = window.open('', '_blank', 'width=1200,height=900')
  if (!printWindow) return false

  printWindow.document.open()
  printWindow.document.write(html)
  printWindow.document.close()
  printWindow.focus()
  printWindow.print()
  return true
}
