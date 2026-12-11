import { ref, type Ref } from 'vue'

import type { QuoteItem } from './quoteTypes'

export type SupplierOption = {
  id: string
  name: string
}

// Helpers of the stock-ai screens (F9-T9). Supplier picker shared by the two screens that save a quote (school purchase and sales suggestions).
export const useQuoteSuppliers = (error: Ref<string>) => {
  const suppliers = ref<SupplierOption[]>([])
  const selectedSupplierId = ref('')

  const loadSuppliers = async () => {
    try {
      const data = await $fetch<{ suppliers: any[] }>('/api/suppliers')
      suppliers.value = (data.suppliers || [])
        .map((supplier) => ({
          id: String(supplier?.id || ''),
          name: String(supplier?.name || '').trim()
        }))
        .filter((supplier) => supplier.id && supplier.name)

      if (!selectedSupplierId.value && suppliers.value.length) {
        selectedSupplierId.value = suppliers.value[0]!.id
      }
    } catch (err: any) {
      error.value = err?.data?.statusMessage || err?.message || 'No se pudo cargar proveedores.'
    }
  }

  return { suppliers, selectedSupplierId, loadSuppliers }
}

export const formatUnits = (value: unknown) => formatNumber(value, { maxDecimals: 3 })

export const normalizeUnit = (value: unknown) =>
  String(value || '')
    .trim()
    .toLowerCase() || 'unidad'

export const quoteCode = (id: string) => String(id || '').slice(0, 8)

// A quote line's factor to the base unit (1 when the presentation is unknown) and its amount.
export const factorForUnit = (item: QuoteItem, unitName: string) => {
  const unit = normalizeUnit(unitName)
  const option = (item.presentation_options || []).find((row) => normalizeUnit(row.unit_name) === unit)
  return option?.factor_to_base && option.factor_to_base > 0 ? Number(option.factor_to_base) : 1
}

export const lineTotal = (item: QuoteItem) => {
  const factor = factorForUnit(item, item.unit_name)
  return Number((Number(item.qty || 0) * factor * Number(item.cost_unit || 0)).toFixed(2))
}
