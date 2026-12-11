import { computed, inject, provide, reactive, ref, watch, type InjectionKey } from 'vue'

import { useQuoteSuppliers } from './common'

// «Compra escolar» (/api/reports/school-restock, papelería vertical): the report, the category picker and the quote
// it saves, shared with its components (F9-T9).

type PriorityLevel = 'critica' | 'alta' | 'media' | 'baja'

export type RestockRecommendation = {
  product_id: string
  sku: string | null
  name: string
  category: string
  brand: string | null
  unit: string
  stock_on_hand: number
  min_stock: number
  avg_cost: number
  sale_price: number
  school_lists_count: number
  school_units_per_set: number
  campaign_demand_units: number
  recent_sales_units: number
  avg_daily_sales: number
  velocity_demand_units: number
  safety_stock_units: number
  target_stock_units: number
  suggested_purchase_qty: number
  estimated_unit_cost: number
  estimated_purchase_cost: number
  expected_revenue: number
  potential_gross_margin: number
  coverage_days: number | null
  priority: PriorityLevel
  priority_score: number
  reasons: string[]
  agents: {
    stock_risk_score: number
    campaign_pressure_score: number
    velocity_score: number
    margin_score: number
  }
}

type RestockReport = {
  scenario: {
    generated_at: string
    min_required_units: number
    fallback_cost_factor: number
  }
  summary: {
    analyzed_products: number
    products_linked_to_lists: number
    suggested_products: number
    critical_count: number
    high_count: number
    medium_count: number
    low_count: number
    stockouts_now: number
    total_buy_units: number
    estimated_investment: number
    expected_revenue: number
    expected_margin: number
    lists_considered: number
    linked_items_considered: number
  }
  overview: string
  recommendations: RestockRecommendation[]
}

type ProductSelection = {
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
  product_name: string
  sku: string | null
}

type CategoryCard = {
  key: string
  label: string
  items: RestockRecommendation[]
  products_count: number
  selected_count: number
  selected_units: number
  selected_investment: number
  suggested_investment: number
}

const toInt = (value: unknown, fallback = 1) => {
  const num = Number(value)
  if (!Number.isFinite(num)) return fallback
  return Math.max(1, Math.trunc(num))
}

const normalizeCategoryKey = (value: string) =>
  String(value || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\s+/g, ' ')
    .trim()

export const unitOptions = (item: RestockRecommendation) => {
  const options = [String(item.unit || '').trim(), 'unidad', 'paquete', 'caja']
    .filter(Boolean)
    .map((value) => value.toLowerCase())

  return Array.from(new Set(options))
}

export const useSchoolRestock = () => {
  const scenario = reactive({
    min_required_units: 12
  })

  const loading = ref(false)
  const savingQuote = ref(false)
  const error = ref('')
  const message = ref('')
  const report = ref<RestockReport | null>(null)
  const categoryModalOpen = ref(false)
  const activeCategoryKey = ref('')
  const modalSearch = ref('')
  const { suppliers, selectedSupplierId, loadSuppliers } = useQuoteSuppliers(error)
  const quoteNotes = ref('')

  const selectionByProduct = reactive<Record<string, ProductSelection>>({})

  const recommendations = computed(() => report.value?.recommendations || [])

  const ensureSelection = (item: RestockRecommendation) => {
    const key = String(item.product_id || '')
    if (!selectionByProduct[key]) {
      selectionByProduct[key] = {
        selected: false,
        qty: toInt(item.suggested_purchase_qty || 1, 1),
        unit: String(item.unit || 'unidad')
      }
    }
    return selectionByProduct[key]
  }

  const selectedQuoteItems = computed<SelectedQuoteItem[]>(() =>
    recommendations.value
      .map((item) => {
        const selection = ensureSelection(item)
        const qty = toInt(selection.qty, 1)
        if (!selection.selected || qty <= 0) return null

        return {
          product_id: String(item.product_id || ''),
          qty,
          unit_name: String(selection.unit || item.unit || 'unidad')
            .trim()
            .toLowerCase() || 'unidad',
          cost_unit: Number(item.estimated_unit_cost || 0),
          suggested_qty: Number(item.suggested_purchase_qty || 0),
          product_name: String(item.name || 'Producto'),
          sku: item.sku || null
        }
      })
      .filter((item): item is SelectedQuoteItem => Boolean(item?.product_id))
  )

  const selectedQuoteUnits = computed(() =>
    selectedQuoteItems.value.reduce((sum, item) => sum + Number(item.qty || 0), 0)
  )

  const sanitizeQty = (item: RestockRecommendation) => {
    const selection = ensureSelection(item)
    selection.qty = toInt(selection.qty, 1)
  }

  const lineInvestment = (item: RestockRecommendation) => {
    const selection = ensureSelection(item)
    if (!selection.selected) return 0
    return Number(selection.qty || 0) * Number(item.estimated_unit_cost || 0)
  }

  const categoryCards = computed<CategoryCard[]>(() => {
    const grouped = new Map<string, { label: string; items: RestockRecommendation[] }>()

    recommendations.value.forEach((item) => {
      const label = String(item.category || 'Sin categoria').trim() || 'Sin categoria'
      const key = normalizeCategoryKey(label) || 'sin categoria'
      const bucket = grouped.get(key) || { label, items: [] }
      bucket.items.push(item)
      grouped.set(key, bucket)
    })

    const cards = Array.from(grouped.entries()).map(([key, bucket]) => {
      const items = bucket.items
      let selectedCount = 0
      let selectedUnits = 0
      let selectedInvestment = 0
      let suggestedInvestment = 0

      items.forEach((item) => {
        suggestedInvestment += Number(item.estimated_purchase_cost || 0)

        const selection = ensureSelection(item)
        if (!selection.selected) return

        selectedCount += 1
        selectedUnits += toInt(selection.qty, 1)
        selectedInvestment += lineInvestment(item)
      })

      return {
        key,
        label: bucket.label,
        items,
        products_count: items.length,
        selected_count: selectedCount,
        selected_units: selectedUnits,
        selected_investment: selectedInvestment,
        suggested_investment: suggestedInvestment
      }
    })

    return cards.sort((a, b) => {
      if (b.selected_investment !== a.selected_investment) {
        return b.selected_investment - a.selected_investment
      }
      return b.suggested_investment - a.suggested_investment
    })
  })

  const totalSelectedInvestment = computed(() =>
    categoryCards.value.reduce((sum, card) => sum + card.selected_investment, 0)
  )

  const generatedAtLabel = computed(() => {
    const raw = report.value?.scenario?.generated_at
    if (!raw) return ''
    return formatDateTime(raw, { fields: DATE_FIELDS.paddedDateTime })
  })

  const activeCategory = computed(() =>
    categoryCards.value.find((card) => card.key === activeCategoryKey.value) || null
  )

  const modalRows = computed(() => {
    const card = activeCategory.value
    if (!card) return []

    const term = String(modalSearch.value || '').trim().toLowerCase()
    if (!term) return card.items

    return card.items.filter((item) => {
      const haystack = `${item.name} ${item.sku || ''} ${item.brand || ''}`.toLowerCase()
      return haystack.includes(term)
    })
  })

  const openCategoryModal = (key: string) => {
    activeCategoryKey.value = key
    modalSearch.value = ''
    categoryModalOpen.value = true
  }

  const closeCategoryModal = () => {
    categoryModalOpen.value = false
    activeCategoryKey.value = ''
  }

  watch(
    recommendations,
    (rows) => {
      rows.forEach((item) => {
        const key = String(item.product_id || '')
        if (!key || selectionByProduct[key]) return
        selectionByProduct[key] = {
          selected: false,
          qty: toInt(item.suggested_purchase_qty || 1, 1),
          unit: String(item.unit || 'unidad')
        }
      })
    },
    { immediate: true }
  )

  watch(categoryCards, (cards) => {
    if (!activeCategoryKey.value) return
    const exists = cards.some((card) => card.key === activeCategoryKey.value)
    if (!exists) closeCategoryModal()
  })

  const loadReport = async () => {
    loading.value = true
    error.value = ''

    try {
      report.value = await $fetch<RestockReport>('/api/reports/school-restock', {
        query: {
          min_required_units: scenario.min_required_units,
          limit: 5000
        }
      })
      message.value = 'Informe actualizado correctamente.'
    } catch (err: any) {
      error.value = err?.data?.statusMessage || err?.message || 'No se pudo generar el informe.'
    } finally {
      loading.value = false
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
      error.value = 'Selecciona al menos un producto para guardar la cotización.'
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
          min_required_units: scenario.min_required_units,
          notes: quoteNotes.value || null,
          items: selectedQuoteItems.value
        }
      })

      selectedQuoteItems.value.forEach((item) => {
        const selection = selectionByProduct[item.product_id]
        if (!selection) return
        selection.selected = false
      })
      quoteNotes.value = ''
      message.value = `Cotización guardada correctamente. Código: ${result.quote_id.slice(0, 8)}`
    } catch (err: any) {
      error.value = err?.data?.statusMessage || err?.message || 'No se pudo guardar la cotización.'
    } finally {
      savingQuote.value = false
    }
  }

  const load = () => Promise.all([loadReport(), loadSuppliers()])

  return {
    scenario,
    loading,
    savingQuote,
    error,
    message,
    report,
    categoryModalOpen,
    modalSearch,
    suppliers,
    selectedSupplierId,
    quoteNotes,
    selectedQuoteItems,
    selectedQuoteUnits,
    categoryCards,
    totalSelectedInvestment,
    generatedAtLabel,
    activeCategory,
    modalRows,
    ensureSelection,
    sanitizeQty,
    lineInvestment,
    openCategoryModal,
    closeCategoryModal,
    loadReport,
    saveSupplierQuote,
    load
  }
}

export type SchoolRestockScreen = ReturnType<typeof useSchoolRestock>

const SCHOOL_RESTOCK_KEY: InjectionKey<SchoolRestockScreen> = Symbol('school-restock')

export const provideSchoolRestock = () => {
  const screen = useSchoolRestock()
  provide(SCHOOL_RESTOCK_KEY, screen)
  return screen
}

export const useSchoolRestockContext = () => {
  const screen = inject(SCHOOL_RESTOCK_KEY)
  if (!screen) throw new Error('useSchoolRestockContext() needs provideSchoolRestock() in SchoolRestockView')
  return screen
}
