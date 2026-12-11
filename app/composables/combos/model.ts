// Kit planner: types and pure helpers shared by useKitWorkspace and components/combos (F9-T6).

export type ProductItem = {
  id: string
  sku: string | null
  name: string
  brand: string | null
  sale_price: number
  avg_cost: number
  stock_on_hand: number
  active: boolean
}

export type ComboTone = "indigo" | "emerald" | "amber" | "rose"
export type ComboPricingMode = "base_cost" | "plus10" | "absolute"
export type ComboSaveState = "idle" | "pending" | "saving" | "saved" | "error"

export type ComboLine = {
  id: string
  qtyPerCombo: number
  selectedProductId: string
  search: string
}

export type ComboComponent = {
  id: string
  label: string
  lines: ComboLine[]
}

export type ComboPlan = {
  id: string
  name: string
  note: string
  tone: ComboTone
  pricingMode: ComboPricingMode
  absolutePrice: number
  goalBags: number
  plannedBags: number
  components: ComboComponent[]
}

export type ComboLineMetrics = {
  line: ComboLine
  product: ProductItem | null
  quantity: number
  availableUnits: number
  unitSalePrice: number
  unitCost: number
  lineCostTotal: number
  lineSaleTotal: number
  assignedTotal: number
  comboUnitPrice: number
  marginPct: number
}

export type ComboComponentMetrics = {
  component: ComboComponent
  lines: ComboLineMetrics[]
  requiredUnits: number
  maxByStock: number
  ready: boolean
}

export type ComboMetrics = {
  combo: ComboPlan
  components: ComboComponentMetrics[]
  flatLines: ComboLineMetrics[]
  comboPrice: number
  baseCostTotal: number
  saleReferenceTotal: number
  maxPossible: number
  unitMargin: number
  marginPct: number
  plannedBags: number
}

export type StockUsageRow = {
  productId: string
  product: ProductItem
  requiredUnits: number
  availableUnits: number
  remainingUnits: number
  overflowUnits: number
  comboNames: string
}

export const toneOptions: Array<{ value: ComboTone; label: string }> = [
  { value: "indigo", label: "Índigo" },
  { value: "emerald", label: "Esmeralda" },
  { value: "amber", label: "Ámbar" },
  { value: "rose", label: "Rosa" },
]

export const toMoney = (value: any) => Number(Math.max(0, toNumber(value)).toFixed(2))
export const toUnits = (value: any, min = 0) => Math.max(min, Math.trunc(toNumber(value)))
export const roundMoney = (value: number) => Number(value.toFixed(2))

export const formatUnits = (value: number) => formatNumber(toUnits(value))

export const getErrorMessage = (err: any, fallback: string) =>
  err?.data?.statusMessage || err?.message || fallback

export const formatSavedAt = (value: string) =>
  formatDateTime(value, { fields: { ...DATE_FIELDS.paddedDateTime, year: "2-digit" } })

export const pricingModeLabel = (mode: ComboPricingMode) => {
  if (mode === "base_cost") return "Base compra"
  if (mode === "plus10") return "Compra +10%"
  return "Precio absoluto"
}

export const toneClasses = (tone: ComboTone) => {
  if (tone === "indigo") {
    return {
      border: "border-indigo-100",
      card: "from-indigo-50 to-white",
      chip: "bg-indigo-50 text-indigo-700",
      strong: "text-indigo-600",
      header: "bg-indigo-600",
      soft: "bg-indigo-50/40",
    }
  }

  if (tone === "emerald") {
    return {
      border: "border-emerald-100",
      card: "from-emerald-50 to-white",
      chip: "bg-emerald-50 text-emerald-700",
      strong: "text-emerald-600",
      header: "bg-emerald-600",
      soft: "bg-emerald-50/40",
    }
  }

  if (tone === "amber") {
    return {
      border: "border-amber-100",
      card: "from-amber-50 to-white",
      chip: "bg-amber-50 text-amber-700",
      strong: "text-amber-600",
      header: "bg-amber-500",
      soft: "bg-amber-50/40",
    }
  }

  return {
    border: "border-rose-100",
    card: "from-rose-50 to-white",
    chip: "bg-rose-50 text-rose-700",
    strong: "text-rose-600",
    header: "bg-rose-500",
    soft: "bg-rose-50/40",
  }
}

export const productLabel = (product: ProductItem) => {
  const fields = [product.name, product.brand || "", product.sku || ""]
    .map((item) => String(item || "").trim())
    .filter(Boolean)
  return fields.join(" · ")
}

export const productHaystack = (product: ProductItem) =>
  `${product.name || ""} ${product.brand || ""} ${product.sku || ""}`

export const resolveComboPrice = (
  combo: ComboPlan,
  baseCostTotal: number,
) => {
  if (combo.pricingMode === "base_cost") return roundMoney(baseCostTotal)
  if (combo.pricingMode === "plus10") return roundMoney(baseCostTotal * 1.1)
  return roundMoney(combo.absolutePrice)
}

export const sanitizeLine = (line: ComboLine) => {
  line.qtyPerCombo = Math.max(1, toUnits(line.qtyPerCombo, 1))
}

export const serializeComboPlans = (comboPlans: ComboPlan[]) =>
  comboPlans.map((combo) => ({
    id: combo.id,
    name: String(combo.name || "").trim(),
    note: String(combo.note || ""),
    tone: combo.tone,
    pricingMode: combo.pricingMode,
    absolutePrice: toMoney(combo.absolutePrice),
    goalBags: toUnits(combo.goalBags),
    plannedBags: toUnits(combo.plannedBags),
    components: combo.components.map((component) => ({
      id: component.id,
      label: String(component.label || "").trim() || "Componente",
      lines: component.lines.map((line) => ({
        id: line.id,
        qtyPerCombo: Math.max(1, toUnits(line.qtyPerCombo, 1)),
        selectedProductId: String(line.selectedProductId || ""),
        search: String(line.search || ""),
      })),
    })),
  }))

export const buildComboMetrics = (combo: ComboPlan, productMap: Map<string, ProductItem>): ComboMetrics => {
  const componentRows: ComboComponentMetrics[] = combo.components.map((component) => {
    const lineRows: ComboLineMetrics[] = component.lines.map((line) => {
      const quantity = Math.max(1, toUnits(line.qtyPerCombo, 1))
      const product = productMap.get(line.selectedProductId) || null
      const availableUnits = product ? toUnits(product.stock_on_hand) : 0
      const unitSalePrice = product ? toMoney(product.sale_price) : 0
      const fallbackCost = product ? toMoney(product.sale_price) : 0
      const unitCost = product ? toMoney(product.avg_cost > 0 ? product.avg_cost : fallbackCost) : 0

      return {
        line,
        product,
        quantity,
        availableUnits,
        unitSalePrice,
        unitCost,
        lineCostTotal: roundMoney(quantity * unitCost),
        lineSaleTotal: roundMoney(quantity * unitSalePrice),
        assignedTotal: 0,
        comboUnitPrice: 0,
        marginPct: 0,
      }
    })

    const selectedLines = lineRows.filter((row) => Boolean(row.product))
    const requiredUnits = selectedLines.reduce((sum, row) => sum + row.quantity, 0)
    const ready = selectedLines.length > 0

    const requiredByProduct = new Map<string, { required: number; available: number }>()
    selectedLines.forEach((row) => {
      if (!row.product) return

      const current = requiredByProduct.get(row.product.id) || {
        required: 0,
        available: row.availableUnits,
      }
      current.required += row.quantity
      requiredByProduct.set(row.product.id, current)
    })

    const maxByStock = ready
      ? Math.min(
          ...Array.from(requiredByProduct.values()).map((item) =>
            item.required > 0 ? Math.floor(item.available / item.required) : 0,
          ),
        )
      : 0

    return {
      component,
      lines: lineRows,
      requiredUnits,
      maxByStock,
      ready,
    }
  })

  const flatLines = componentRows.flatMap((component) =>
    component.lines.filter((line) => Boolean(line.product)),
  )

  const baseCostTotal = roundMoney(
    flatLines.reduce((sum, row) => sum + row.lineCostTotal, 0),
  )
  const saleReferenceTotal = roundMoney(
    flatLines.reduce((sum, row) => sum + row.lineSaleTotal, 0),
  )

  const comboPrice = resolveComboPrice(combo, baseCostTotal)

  const useSaleReference = combo.pricingMode === "absolute" && saleReferenceTotal > 0
  const weightedRows = flatLines.map((row, index) => ({
    row,
    index,
    weight: useSaleReference ? row.lineSaleTotal : row.lineCostTotal,
  }))
  const totalWeight = weightedRows.reduce((sum, item) => sum + item.weight, 0)

  if (totalWeight > 0 && comboPrice > 0) {
    const targetCents = Math.round(comboPrice * 100)
    const allocations = weightedRows.map((item) => {
      const exact = (targetCents * item.weight) / totalWeight
      const cents = Math.floor(exact)
      return {
        ...item,
        cents,
        fraction: exact - cents,
      }
    })

    const assignedCents = allocations.reduce((sum, item) => sum + item.cents, 0)
    let remainder = targetCents - assignedCents
    allocations.sort((a, b) => {
      if (b.fraction !== a.fraction) return b.fraction - a.fraction
      return a.index - b.index
    })

    let cursor = 0
    while (remainder > 0 && allocations.length > 0) {
      allocations[cursor % allocations.length]!.cents += 1
      remainder -= 1
      cursor += 1
    }

    allocations.sort((a, b) => a.index - b.index)
    allocations.forEach((item) => {
      item.row.assignedTotal = roundMoney(item.cents / 100)
    })
  } else {
    flatLines.forEach((row) => {
      row.assignedTotal = 0
    })
  }

  flatLines.forEach((row) => {
    row.comboUnitPrice = row.quantity > 0 ? roundMoney(row.assignedTotal / row.quantity) : 0
    row.marginPct =
      row.lineCostTotal > 0
        ? roundMoney(((row.assignedTotal - row.lineCostTotal) / row.lineCostTotal) * 100)
        : 0
  })

  const readyComponents = componentRows.filter((row) => row.ready)
  const maxPossible = readyComponents.length
    ? Math.min(...readyComponents.map((row) => row.maxByStock))
    : 0

  const unitMargin = roundMoney(comboPrice - baseCostTotal)
  const marginPct = comboPrice > 0 ? roundMoney((unitMargin / comboPrice) * 100) : 0
  const plannedBags = Math.min(toUnits(combo.plannedBags), maxPossible)

  return {
    combo,
    components: componentRows,
    flatLines,
    comboPrice,
    baseCostTotal,
    saleReferenceTotal,
    maxPossible,
    unitMargin,
    marginPct,
    plannedBags,
  }
}

export const comboChecklist = (metric: ComboMetrics) => {
  const result: string[] = []
  const seen = new Set<string>()

  metric.flatLines.forEach((row) => {
    if (!row.product) return
    if (seen.has(row.product.id)) return
    seen.add(row.product.id)
    result.push(row.product.name)
  })

  metric.components.forEach((componentRow) => {
    const hasSelected = componentRow.lines.some((row) => Boolean(row.product))
    if (hasSelected) return

    const fallbackLabel = String(componentRow.component.label || "").trim()
    if (!fallbackLabel) return
    if (result.includes(`Pendiente: ${fallbackLabel}`)) return
    result.push(`Pendiente: ${fallbackLabel}`)
  })

  return result
}

export const summarizeTotals = (comboMetrics: ComboMetrics[]) => {
  const totalBags = comboMetrics.reduce((sum, metric) => sum + metric.plannedBags, 0)
  const revenue = roundMoney(
    comboMetrics.reduce((sum, metric) => sum + metric.plannedBags * metric.comboPrice, 0),
  )
  const estimatedCost = roundMoney(
    comboMetrics.reduce(
      (sum, metric) => sum + metric.plannedBags * metric.baseCostTotal,
      0,
    ),
  )
  const margin = roundMoney(revenue - estimatedCost)
  const marginPct = revenue > 0 ? roundMoney((margin / revenue) * 100) : 0

  return {
    totalBags,
    revenue,
    estimatedCost,
    margin,
    marginPct,
  }
}

export const buildStockUsageRows = (comboMetrics: ComboMetrics[]): StockUsageRow[] => {
  const usage = new Map<
    string,
    { product: ProductItem; requiredUnits: number; comboNames: Set<string> }
  >()

  comboMetrics.forEach((metric) => {
    if (metric.plannedBags <= 0) return

    metric.flatLines.forEach((line) => {
      if (!line.product) return

      const required = metric.plannedBags * line.quantity
      const current = usage.get(line.product.id) || {
        product: line.product,
        requiredUnits: 0,
        comboNames: new Set<string>(),
      }

      current.requiredUnits += required
      current.comboNames.add(metric.combo.name)
      usage.set(line.product.id, current)
    })
  })

  return Array.from(usage.values())
    .map((row) => {
      const availableUnits = toUnits(row.product.stock_on_hand)
      const remainingUnits = availableUnits - row.requiredUnits
      const overflowUnits = Math.max(0, -remainingUnits)
      return {
        productId: row.product.id,
        product: row.product,
        requiredUnits: row.requiredUnits,
        availableUnits,
        remainingUnits,
        overflowUnits,
        comboNames: Array.from(row.comboNames).join(", "),
      }
    })
    .sort((a, b) => {
      if (a.overflowUnits !== b.overflowUnits) return b.overflowUnits - a.overflowUnits
      return b.requiredUnits - a.requiredUnits
    })
}
