import { computed, reactive, ref, watch } from 'vue'

import { normalizeUnit, useQuoteSuppliers } from './common'

// «Sugeridos por ventas» (/api/reports/sales-restock, core purchases): suggestions, selection synced with the active
// draft quote, and saving it (F9-T9).

type Suggestion = {
  product_id: string
  sku: string | null
  name: string
  brand: string | null
  category: string
  unit: string
  stock_on_hand: number
  purchases_period_units: number
  sales_recorded_period_units: number
  adjust_out_period_units: number
  sales_period_units: number
  remaining_from_period_purchases: number
  reference_demand_units: number
  suggested_purchase_qty: number
  is_suggested: boolean
  estimated_unit_cost: number
  estimated_purchase_cost: number
}

type SuggestionReport = {
  scenario: {
    generated_at: string
    as_of_date: string
    base_period_start: string
    base_period_end_inclusive: string
    include_adjust_out_as_sales: boolean
  }
  summary: {
    analyzed_products: number
    suggested_products: number
    total_buy_units: number
    estimated_investment: number
  }
  suggestions: Suggestion[]
}

type StatusFilter = 'todos' | 'comprar' | 'monitorear'

type SuggestionSelection = {
  selected: boolean
  qty: number
  unit: string
}
type SelectedQuoteItem = {
  product_id: string
  qty: number
  unit_name: string
  cost_unit: number
  suggested_qty: number
  brand: string | null
  product_name: string
  sku: string | null
}

type ActiveQuote = {
  id: string
  supplier_id: string
  min_required_units: number
  status: string
  notes: string | null
  total_items: number
  total_units: number
  total_cost: number
  created_at: string
  updated_at: string
}

type ActiveQuoteItem = {
  id: string
  product_id: string
  qty: number
  suggested_qty: number
  unit_name: string
  cost_unit: number
  brand: string | null
  product_name: string | null
  sku: string | null
}

const toQty = (value: unknown, fallback = 1) => {
  const parsed = Number(value)
  if (!Number.isFinite(parsed)) return fallback
  return Math.max(1, Number(parsed.toFixed(3)))
}

export const useSalesSuggestions = () => {
  const loading = ref(false)
  const savingQuote = ref(false)
  const error = ref('')
  const message = ref('')
  const report = ref<SuggestionReport | null>(null)
  const statusFilter = ref<StatusFilter>('todos')
  const { suppliers, selectedSupplierId, loadSuppliers } = useQuoteSuppliers(error)
  const quoteNotes = ref('')
  const saveModalOpen = ref(false)
  const selectionByProduct = reactive<Record<string, SuggestionSelection>>({})
  const activeQuote = ref<ActiveQuote | null>(null)
  const activeQuoteItems = ref<ActiveQuoteItem[]>([])
  
  const generatedAtLabel = computed(() => {
    const raw = report.value?.scenario?.generated_at
    if (!raw) return '-'
    return formatDateTime(raw, { fields: DATE_FIELDS.paddedDateTime })
  })

  const periodLabel = computed(() => {
    const start = report.value?.scenario?.base_period_start || '-'
    const end = report.value?.scenario?.base_period_end_inclusive || '-'
    return `${start} - ${end}`
  })

  const filteredSuggestions = computed(() => {
    const rows = report.value?.suggestions || []
    if (statusFilter.value === 'comprar') {
      return rows.filter((item) => item.is_suggested)
    }
    if (statusFilter.value === 'monitorear') {
      return rows.filter((item) => !item.is_suggested)
    }
    return rows
  })

  const statusFilterLabel = computed(() => {
    if (statusFilter.value === 'comprar') return 'Comprar ahora'
    if (statusFilter.value === 'monitorear') return 'Monitorear'
    return 'Todos'
  })

  const filteredSummary = computed(() => {
    const rows = filteredSuggestions.value
    return {
      products: rows.length,
      total_buy_units: rows.reduce((sum, item) => sum + Number(item.suggested_purchase_qty || 0), 0),
      estimated_investment: rows.reduce((sum, item) => sum + Number(item.estimated_purchase_cost || 0), 0)
    }
  })

  const ensureSelection = (item: Suggestion) => {
    const key = String(item.product_id || '')
    if (!selectionByProduct[key]) {
      selectionByProduct[key] = {
        selected: false,
        qty: toQty(item.suggested_purchase_qty || 1, 1),
        unit: normalizeUnit(item.unit)
      }
    }
    return selectionByProduct[key]
  }

  const selectedQuoteItems = computed<SelectedQuoteItem[]>(() => {
    const rows = report.value?.suggestions || []
    return rows
      .map((item) => {
        const selection = ensureSelection(item)
        if (!selection.selected) return null

        return {
          product_id: String(item.product_id || ''),
          qty: toQty(selection.qty, 1),
          unit_name: normalizeUnit(selection.unit || item.unit),
          cost_unit: Number(item.estimated_unit_cost || 0),
          suggested_qty: Number(item.suggested_purchase_qty || 0),
          brand: item.brand || null,
          product_name: String(item.name || 'Producto'),
          sku: item.sku || null
        }
      })
      .filter((item): item is SelectedQuoteItem => Boolean(item?.product_id))
  })

  const selectedQuoteUnits = computed(() =>
    selectedQuoteItems.value.reduce((sum, item) => sum + Number(item.qty || 0), 0)
  )

  const selectedQuoteCost = computed(() =>
    selectedQuoteItems.value.reduce((sum, item) => sum + Number(item.qty || 0) * Number(item.cost_unit || 0), 0)
  )

  const activeQuoteProductIds = computed(() => {
    const set = new Set<string>()
    activeQuoteItems.value.forEach((item) => {
      const id = String(item.product_id || '').trim()
      if (!id) return
      set.add(id)
    })
    return set
  })

  const isInActiveQuote = (productId: string) => activeQuoteProductIds.value.has(String(productId || '').trim())

  const openSaveModal = () => {
    if (!selectedQuoteItems.value.length) return
    saveModalOpen.value = true
  }

  const closeSaveModal = () => {
    saveModalOpen.value = false
  }

  const syncSelectionsFromActiveQuote = () => {
    const rows = report.value?.suggestions || []
    const activeByProduct = new Map<string, ActiveQuoteItem>()
    activeQuoteItems.value.forEach((item) => {
      const productId = String(item.product_id || '').trim()
      if (!productId) return
      activeByProduct.set(productId, item)
    })

    rows.forEach((item) => {
      const selection = ensureSelection(item)
      const activeItem = activeByProduct.get(String(item.product_id || '').trim())

      if (!activeItem) {
        selection.selected = false
        if (Number(selection.qty || 0) <= 0) {
          selection.qty = toQty(item.suggested_purchase_qty || 1, 1)
        }
        selection.unit = normalizeUnit(selection.unit || item.unit)
        return
      }

      selection.selected = true
      selection.qty = toQty(activeItem.qty || item.suggested_purchase_qty || 1, 1)
      selection.unit = normalizeUnit(activeItem.unit_name || item.unit)
    })
  }

  const loadActiveQuote = async () => {
    try {
      const data = await $fetch<{ quote: ActiveQuote | null; items: ActiveQuoteItem[] }>('/api/suppliers/quotes/active')
      activeQuote.value = data.quote || null
      activeQuoteItems.value = Array.isArray(data.items) ? data.items : []

      if (activeQuote.value?.supplier_id) {
        selectedSupplierId.value = activeQuote.value.supplier_id
      }
      quoteNotes.value = activeQuote.value?.notes || ''
    } catch (err: any) {
      error.value = err?.data?.statusMessage || err?.message || 'No se pudo cargar la cotización activa.'
    }
  }

  const saveSupplierQuote = async () => {
    error.value = ''
    message.value = ''

    if (!selectedSupplierId.value) {
      error.value = 'Selecciona un proveedor para guardar la cotización.'
      return
    }
    if (!selectedQuoteItems.value.length) {
      error.value = 'Selecciona al menos un producto en la columna Action.'
      return
    }

    savingQuote.value = true
    try {
      const result = await $fetch<{
        ok: boolean
        quote_id: string
        total_items: number
        total_units: number
        total_cost: number
      }>('/api/suppliers/quotes/create', {
        method: 'POST',
        body: {
          supplier_id: selectedSupplierId.value,
          min_required_units: 12,
          notes: quoteNotes.value || null,
          items: selectedQuoteItems.value
        }
      })

      message.value = `Cotización activa guardada. Código: ${String(result.quote_id || '').slice(0, 8)}`
      await loadActiveQuote()
      syncSelectionsFromActiveQuote()
      closeSaveModal()
    } catch (err: any) {
      error.value = err?.data?.statusMessage || err?.message || 'No se pudo guardar la cotización.'
    } finally {
      savingQuote.value = false
    }
  }

  watch(
    [() => report.value?.suggestions || [], () => activeQuoteItems.value],
    () => {
      syncSelectionsFromActiveQuote()
    },
    { immediate: true }
  )

  const loadReport = async () => {
    loading.value = true
    error.value = ''
    message.value = ''

    try {
      report.value = await $fetch<SuggestionReport>('/api/reports/sales-restock', {
        query: {
          as_of_date: '2026-03-09',
          limit: 5000
        }
      })
      message.value = 'Sugerencias actualizadas.'
    } catch (err: any) {
      error.value = err?.data?.statusMessage || err?.message || 'No se pudo cargar sugerencias.'
    } finally {
      loading.value = false
    }
  }

  const load = () => Promise.all([loadReport(), loadSuppliers(), loadActiveQuote()])

  return {
    loading,
    savingQuote,
    error,
    message,
    report,
    statusFilter,
    suppliers,
    selectedSupplierId,
    quoteNotes,
    saveModalOpen,
    activeQuote,
    generatedAtLabel,
    periodLabel,
    filteredSuggestions,
    statusFilterLabel,
    filteredSummary,
    ensureSelection,
    selectedQuoteItems,
    selectedQuoteUnits,
    selectedQuoteCost,
    isInActiveQuote,
    openSaveModal,
    closeSaveModal,
    saveSupplierQuote,
    loadReport,
    load
  }
}
