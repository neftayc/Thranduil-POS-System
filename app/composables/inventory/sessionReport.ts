import { normalizeNumber, normalizeSignedUnits, normalizeUnits } from './countDrafts'

type ReportProduct = { id: string; sku?: string | null; name?: string | null }

// CSV of the open count session, downloaded by the browser (F9-T11).
export const downloadSessionReport = (session: { code: string }, sessionItems: any[], products: ReportProduct[]) => {
  const rows = sessionItems.map((item) => {
    const product = products.find((p) => p.id === item.product_id)
    return {
      session_code: session.code,
      product_sku: product?.sku || '',
      product_name: product?.name || '',
      stock_system: normalizeUnits(item.stock_system),
      contado: normalizeUnits(item.counted),
      no_vendible: normalizeUnits(item.non_sellable),
      stock_final: normalizeUnits(item.stock_final),
      ajuste: normalizeSignedUnits(item.delta_qty),
      costo_promedio: normalizeNumber(item.avg_cost).toFixed(4),
      motivo: item.reason || '',
      reconfirmado: item.reconfirmed ? 'si' : 'no',
      aplicado_en: item.applied_at ? formatDateTime(item.applied_at, { fields: DATE_FIELDS.numericDateTime }) : ''
    }
  })

  const headers = Object.keys(rows[0]!)
  const csvLines = [headers.join(',')]

  for (const row of rows) {
    const values = headers.map((key) => {
      const raw = String((row as any)[key] ?? '')
      return `"${raw.replace(/"/g, '""')}"`
    })
    csvLines.push(values.join(','))
  }

  const blob = new Blob([csvLines.join('\n')], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `${session.code}-reporte-inventario.csv`
  link.click()
  URL.revokeObjectURL(url)
}
