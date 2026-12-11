import { computed, inject, provide, reactive, ref, type InjectionKey } from 'vue'

import { factorForUnit, formatUnits, lineTotal, normalizeUnit, quoteCode } from './stockAi/common'
import { printQuoteProducts } from './stockAi/printQuote'
import { normalizeBrand, useQuoteBrand } from './stockAi/quoteBrand'
import type { OriginalState, PendingUnitChange, QuoteDetail, QuoteItem, QuoteSummary, UnitOption } from './stockAi/quoteTypes'

const toQty = (value: unknown, fallback = 1) => {
  const parsed = Number(value)
  if (!Number.isFinite(parsed)) return fallback
  return Math.max(0.001, Number(parsed.toFixed(3)))
}

export const generatedAtLabel = (value: string) => formatDateTime(value, { fields: DATE_FIELDS.paddedDateTime })

// State of the supplier quotes tab (list, editable detail, unit rounding, JSON and print), shared with its
// components (F9-T9). The brand flow lives in stockAi/quoteBrand.
export const useSupplierQuotes = () => {
  const quotes = ref<QuoteSummary[]>([])
  const quoteSearch = ref('')
  const selectedQuoteId = ref('')
  const quoteDetail = ref<QuoteDetail | null>(null)
  const quoteItems = ref<QuoteItem[]>([])
  const loadingQuotes = ref(false)
  const loadingDetail = ref(false)
  const saving = ref(false)
  const message = ref('')
  const error = ref('')
  const jsonModalOpen = ref(false)
  const jsonCopied = ref(false)
  const confirmUnitModalOpen = ref(false)
  const pendingUnitChange = ref<PendingUnitChange | null>(null)
  const originalByItem = reactive<Record<string, OriginalState>>({})
  const brand = useQuoteBrand({
    quoteItems,
    quoteDetail,
    selectedQuoteId,
    error,
    message,
    reloadDetail: () => loadQuoteDetail(String(selectedQuoteId.value || ''))
  })

  const filteredQuotes = computed(() => {
    const term = String(quoteSearch.value || '').trim().toLowerCase()
    if (!term) return quotes.value

    return quotes.value.filter((row) => {
      const haystack = `${row.supplier_name} ${quoteCode(row.id)} ${row.created_at}`.toLowerCase()
      return haystack.includes(term)
    })
  })

  const hasChanges = computed(() =>
    quoteItems.value.some((item) => {
      const original = originalByItem[item.id]
      if (!original) return true
      const qtyChanged = Math.abs(Number(original.qty || 0) - Number(item.qty || 0)) > 0.0001
      const unitChanged = normalizeUnit(original.unit_name) !== normalizeUnit(item.unit_name)
      return qtyChanged || unitChanged
    })
  )

  const editedTotalCost = computed(() =>
    Number(quoteItems.value.reduce((sum, item) => sum + lineTotal(item), 0).toFixed(2))
  )

  const editedTotalProducts = computed(() => quoteItems.value.length)

  const changedItemsPayload = computed(() =>
    quoteItems.value
      .filter((item) => {
        const original = originalByItem[item.id]
        if (!original) return true

        const qtyChanged = Math.abs(Number(original.qty || 0) - Number(item.qty || 0)) > 0.0001
        const unitChanged = normalizeUnit(original.unit_name) !== normalizeUnit(item.unit_name)
        return qtyChanged || unitChanged
      })
      .map((item) => ({
        id: item.id,
        qty: toQty(item.qty, 1),
        unit_name: normalizeUnit(item.unit_name)
      }))
  )

  const setItemQty = (item: QuoteItem) => {
    item.qty = toQty(item.qty, 1)
  }

  const closeUnitModal = () => {
    confirmUnitModalOpen.value = false
    pendingUnitChange.value = null
  }

  const confirmUnitModalBody = computed(() => {
    const pending = pendingUnitChange.value
    if (!pending) return ''

    return `Para cambiar "${pending.item_name}" a ${pending.next_unit}, necesitamos múltiplos de ${formatUnits(pending.next_factor)} unidades base. Actualmente tienes ${formatUnits(pending.current_base_qty)} unidades base; aumentaremos ${formatUnits(pending.missing_base_qty)} unidades para llegar a ${formatUnits(pending.adjusted_base_qty)} unidades base (${formatUnits(pending.adjusted_presentation_qty)} ${pending.next_unit}).`
  })

  const applyPendingUnitChange = () => {
    const pending = pendingUnitChange.value
    if (!pending) return

    const item = quoteItems.value.find((row) => row.id === pending.item_id)
    if (!item) {
      closeUnitModal()
      return
    }

    item.unit_name = pending.next_unit
    item.qty = toQty(pending.adjusted_presentation_qty, 1)
    closeUnitModal()
  }

  const setItemUnit = (item: QuoteItem, nextUnitRaw: string) => {
    const previousUnit = normalizeUnit(item.unit_name)
    const nextUnit = normalizeUnit(nextUnitRaw)
    if (previousUnit === nextUnit) return

    const previousFactor = factorForUnit(item, previousUnit)
    const nextFactor = factorForUnit(item, nextUnit)
    const currentBaseQty = Number((toQty(item.qty, 1) * previousFactor).toFixed(3))
    const exactNewQty = currentBaseQty / nextFactor

    if (nextFactor > 1) {
      const roundedPresentationQty = Math.ceil(exactNewQty - 1e-9)
      const adjustedBaseQty = Number((roundedPresentationQty * nextFactor).toFixed(3))
      const missingBaseQty = Number((adjustedBaseQty - currentBaseQty).toFixed(3))

      if (missingBaseQty > 0.0001) {
        pendingUnitChange.value = {
          item_id: item.id,
          item_name: item.name,
          previous_unit: previousUnit,
          next_unit: nextUnit,
          previous_factor: previousFactor,
          next_factor: nextFactor,
          current_base_qty: currentBaseQty,
          missing_base_qty: missingBaseQty,
          adjusted_base_qty: adjustedBaseQty,
          adjusted_presentation_qty: roundedPresentationQty
        }
        confirmUnitModalOpen.value = true
        return
      }
    }

    item.unit_name = nextUnit
    item.qty = toQty(exactNewQty, 1)
  }

  const onUnitChange = (item: QuoteItem, event: Event) => {
    const target = event.target as HTMLSelectElement | null
    setItemUnit(item, target?.value || item.unit_name)
  }

  const jsonPreview = computed(() => {
    const quote = quoteDetail.value
    const payload = {
      quote_id: String(quote?.id || ''),
      supplier_name: String(quote?.supplier_name || ''),
      created_at: String(quote?.created_at || ''),
      items: quoteItems.value.map((item) => ({
        id: String(item.id || ''),
        product_id: String(item.product_id || ''),
        sku: item.sku || null,
        name: String(item.name || ''),
        brand: normalizeBrand(item.brand),
        qty: Number(Number(item.qty || 0).toFixed(3)),
        unit_name: normalizeUnit(item.unit_name),
        cost_unit: Number(Number(item.cost_unit || 0).toFixed(4))
      }))
    }

    return JSON.stringify(payload, null, 2)
  })

  const openJsonModal = () => {
    error.value = ''
    message.value = ''
    jsonCopied.value = false

    if (!selectedQuoteId.value || !quoteItems.value.length) {
      error.value = 'Selecciona una cotización con productos para ver el JSON.'
      return
    }

    jsonModalOpen.value = true
  }

  const closeJsonModal = () => {
    jsonModalOpen.value = false
    jsonCopied.value = false
  }

  const copyJsonToClipboard = async () => {
    error.value = ''
    try {
      await navigator.clipboard.writeText(jsonPreview.value)
      jsonCopied.value = true
      message.value = 'JSON copiado al portapapeles.'
    } catch (err: any) {
      error.value = err?.message || 'No se pudo copiar el JSON.'
    }
  }

  const loadQuotes = async () => {
    loadingQuotes.value = true
    error.value = ''

    try {
      const data = await $fetch<{ quotes: QuoteSummary[] }>('/api/suppliers/quotes/page')
      quotes.value = data.quotes || []

      if (!selectedQuoteId.value && quotes.value.length) {
        selectedQuoteId.value = quotes.value[0]!.id
        await loadQuoteDetail(selectedQuoteId.value)
      }
    } catch (err: any) {
      error.value = err?.data?.statusMessage || err?.message || 'No se pudo cargar cotizaciones.'
    } finally {
      loadingQuotes.value = false
    }
  }

  const loadQuoteDetail = async (quoteId: string) => {
    if (!quoteId) return
    loadingDetail.value = true
    error.value = ''
    message.value = ''

    try {
      const data = await $fetch<{ quote: QuoteDetail; items: QuoteItem[] }>(`/api/suppliers/quotes/${quoteId}`)
      quoteDetail.value = data.quote
      quoteItems.value = (data.items || [])
        .map((item) => {
          const baseUnit = normalizeUnit((item as any)?.base_unit || 'unidad')
          const currentUnit = normalizeUnit(item.unit_name)
          const rawOptions = Array.isArray((item as any)?.presentation_options)
            ? (item as any).presentation_options
                .map((option: any) => ({
                  unit_name: normalizeUnit(option?.unit_name),
                  factor_to_base: Number(option?.factor_to_base || 1)
                }))
                .filter((option: UnitOption) => Number(option.factor_to_base || 0) > 0)
            : []

          const optionsMap = new Map<string, UnitOption>()
          optionsMap.set(baseUnit, { unit_name: baseUnit, factor_to_base: 1 })
          rawOptions.forEach((option: UnitOption) => {
            optionsMap.set(option.unit_name, option)
          })
          if (!optionsMap.has(currentUnit)) {
            optionsMap.set(currentUnit, { unit_name: currentUnit, factor_to_base: 1 })
          }

          return {
            ...item,
            base_unit: baseUnit,
            unit_name: currentUnit,
            presentation_options: Array.from(optionsMap.values()).sort((a, b) => a.factor_to_base - b.factor_to_base),
            qty: Number(item.qty || 0)
          }
        })
        .sort((a, b) => {
          const nameOrder = String(a.name || '').localeCompare(String(b.name || ''), 'es', { sensitivity: 'base' })
          if (nameOrder !== 0) return nameOrder
          return String(a.sku || '').localeCompare(String(b.sku || ''), 'es', { sensitivity: 'base' })
        })

      brand.resetBrandDrafts(quoteItems.value)

      Object.keys(originalByItem).forEach((key) => {
        delete originalByItem[key]
      })
      quoteItems.value.forEach((item) => {
        originalByItem[item.id] = {
          qty: Number(item.qty || 0),
          unit_name: normalizeUnit(item.unit_name)
        }
      })
    } catch (err: any) {
      error.value = err?.data?.statusMessage || err?.message || 'No se pudo cargar el detalle.'
      quoteDetail.value = null
      quoteItems.value = []
    } finally {
      loadingDetail.value = false
    }
  }

  const saveChanges = async () => {
    error.value = ''
    message.value = ''

    if (!selectedQuoteId.value) {
      error.value = 'Selecciona una cotización.'
      return
    }
    if (!changedItemsPayload.value.length) {
      message.value = 'No hay cambios para guardar.'
      return
    }

    saving.value = true
    try {
      const result = await $fetch<{
        ok: boolean
        total_items: number
        total_units: number
        total_cost: number
      }>(`/api/suppliers/quotes/${selectedQuoteId.value}`, {
        method: 'PATCH',
        body: {
          items: changedItemsPayload.value
        }
      })

      quoteItems.value.forEach((item) => {
        originalByItem[item.id] = {
          qty: Number(item.qty || 0),
          unit_name: normalizeUnit(item.unit_name)
        }
      })

      if (quoteDetail.value) {
        quoteDetail.value.total_items = Number(result.total_items || 0)
        quoteDetail.value.total_units = Number(result.total_units || 0)
        quoteDetail.value.total_cost = Number(result.total_cost || 0)
      }

      quotes.value = quotes.value.map((row) =>
        row.id === selectedQuoteId.value
          ? {
              ...row,
              total_items: Number(result.total_items ?? row.total_items),
              total_units: Number(result.total_units ?? row.total_units),
              total_cost: Number(result.total_cost ?? row.total_cost)
            }
          : row
      )

      message.value = 'Cotización actualizada correctamente.'
    } catch (err: any) {
      error.value = err?.data?.statusMessage || err?.message || 'No se pudo guardar cambios.'
    } finally {
      saving.value = false
    }
  }

  const selectQuote = async (quoteId: string) => {
    if (!quoteId || quoteId === selectedQuoteId.value) return
    selectedQuoteId.value = quoteId
    await loadQuoteDetail(quoteId)
  }

  const printProductsList = () => {
    if (!quoteDetail.value || !quoteItems.value.length) {
      error.value = 'No hay productos para imprimir.'
      return
    }
    if (!printQuoteProducts(quoteItems.value)) {
      error.value = 'No se pudo abrir la ventana de impresion.'
    }
  }

  return {
    ...brand,
    quotes,
    quoteSearch,
    selectedQuoteId,
    quoteDetail,
    quoteItems,
    loadingQuotes,
    loadingDetail,
    saving,
    message,
    error,
    jsonModalOpen,
    jsonCopied,
    confirmUnitModalOpen,
    pendingUnitChange,
    filteredQuotes,
    hasChanges,
    editedTotalCost,
    editedTotalProducts,
    setItemQty,
    closeUnitModal,
    confirmUnitModalBody,
    applyPendingUnitChange,
    onUnitChange,
    jsonPreview,
    openJsonModal,
    closeJsonModal,
    copyJsonToClipboard,
    loadQuotes,
    saveChanges,
    selectQuote,
    printProductsList
  }
}

export type SupplierQuotesScreen = ReturnType<typeof useSupplierQuotes>

const SUPPLIER_QUOTES_KEY: InjectionKey<SupplierQuotesScreen> = Symbol('supplier-quotes')

export const provideSupplierQuotes = () => {
  const screen = useSupplierQuotes()
  provide(SUPPLIER_QUOTES_KEY, screen)
  return screen
}

export const useSupplierQuotesContext = () => {
  const screen = inject(SUPPLIER_QUOTES_KEY)
  if (!screen) throw new Error('useSupplierQuotesContext() needs provideSupplierQuotes() in QuotesView')
  return screen
}
