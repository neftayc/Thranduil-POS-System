import { computed, reactive, ref, type Ref } from 'vue'

import { normalizeUnit } from './common'
import type { BrandActionMode, BrandCheckMatch, BrandCheckResponse, QuoteDetail, QuoteItem } from './quoteTypes'

export const normalizeBrand = (value: unknown) => {
  const raw = String(value ?? '').trim()
  return raw ? raw : null
}

const toQty = (value: unknown, fallback = 1) => {
  const parsed = Number(value)
  if (!Number.isFinite(parsed)) return fallback
  return Math.max(0.001, Number(parsed.toFixed(3)))
}

// Brand of a quote line: the per-line brand picker and the check that adds or swaps the product with another brand,
// creating it when it does not exist (F9-T9).
export const useQuoteBrand = (ctx: {
  quoteItems: Ref<QuoteItem[]>
  quoteDetail: Ref<QuoteDetail | null>
  selectedQuoteId: Ref<string>
  error: Ref<string>
  message: Ref<string>
  reloadDetail: () => Promise<void>
}) => {
  const { quoteItems, quoteDetail, selectedQuoteId, error, message, reloadDetail } = ctx
  const brandCheckModalOpen = ref(false)
  const brandCheckMode = ref<'exists' | 'not_found'>('exists')
  const brandCheckItemId = ref('')
  const brandCheckProductName = ref('')
  const brandCheckRequestedBrand = ref<string | null>(null)
  const brandCheckMatch = ref<BrandCheckMatch | null>(null)
  const brandCheckLoadingItemId = ref('')
  const brandCreateLoading = ref(false)
  const brandActionMode = ref<BrandActionMode>('append')
  const brandDropdownItemId = ref('')
  const brandDraftByItem = reactive<Record<string, string>>({})

  const brandOptions = computed(() => {
    const map = new Map<string, string>()
    quoteItems.value.forEach((item) => {
      const brand = normalizeBrand(item.brand)
      if (!brand) return
      const key = brand.toLowerCase()
      if (!map.has(key)) map.set(key, brand)
    })
    return Array.from(map.values()).sort((a, b) => a.localeCompare(b, 'es', { sensitivity: 'base' }))
  })

  const isBrandDropdownOpen = (itemId: string) => brandDropdownItemId.value === itemId

  const brandDraftValue = (item: QuoteItem) => {
    const key = String(item.id || '')
    if (!Object.prototype.hasOwnProperty.call(brandDraftByItem, key)) {
      brandDraftByItem[key] = item.brand || ''
    }
    return String(brandDraftByItem[key] || '')
  }

  const filteredBrandOptionsForItem = (item: QuoteItem) => {
    const term = brandDraftValue(item)
      .trim()
      .toLowerCase()

    return brandOptions.value
      .filter((brand) => {
        if (!term) return true
        return brand.toLowerCase().includes(term)
      })
      .slice(0, 10)
  }

  const openBrandDropdown = (itemId: string) => {
    brandDropdownItemId.value = itemId
  }

  const toggleBrandDropdown = (itemId: string) => {
    brandDropdownItemId.value = brandDropdownItemId.value === itemId ? '' : itemId
  }

  const closeBrandDropdown = (itemId?: string) => {
    if (!itemId || brandDropdownItemId.value === itemId) {
      brandDropdownItemId.value = ''
    }
  }

  const brandMatchAlreadyInQuote = computed(() => {
    const matchId = String(brandCheckMatch.value?.id || '').trim()
    if (!matchId) return false
    const sourceItemId = String(brandCheckItemId.value || '')
    return quoteItems.value.some((item) => {
      const sameProduct = String(item.product_id || '').trim() === matchId
      if (!sameProduct) return false
      if (brandActionMode.value === 'append') return true
      return String(item.id || '') !== sourceItemId
    })
  })

  const brandActionLabel = computed(() =>
    brandActionMode.value === 'replace' ? 'cambio de marca' : 'agregado de marca'
  )

  const onBrandInput = (item: QuoteItem, event: Event) => {
    const target = event.target as HTMLInputElement | null
    brandDraftByItem[item.id] = String(target?.value ?? '')
  }

  const onBrandBlur = (item: QuoteItem) => {
    window.setTimeout(() => {
      closeBrandDropdown(item.id)
    }, 110)
  }

  const onBrandEnter = (item: QuoteItem, event: KeyboardEvent) => {
    event.preventDefault()
    void onBrandCommit(item, 'append')
  }

  const closeBrandCheckModal = () => {
    brandCheckModalOpen.value = false
    brandCheckMatch.value = null
    brandCheckItemId.value = ''
    brandCheckProductName.value = ''
    brandCheckRequestedBrand.value = null
    brandCheckMode.value = 'exists'
    brandActionMode.value = 'append'
  }

  const verifyBrandForItem = async (item: QuoteItem, requestedBrand: string | null, actionMode: BrandActionMode) => {
    if (normalizeBrand(item.brand) === requestedBrand) return
    if (!String(item.name || '').trim()) return

    brandCheckLoadingItemId.value = item.id
    try {
      const result = await $fetch<BrandCheckResponse>('/api/products/verify-brand', {
        method: 'POST',
        body: {
          name: item.name,
          brand: requestedBrand,
          exclude_product_id: null
        }
      })

      brandCheckItemId.value = item.id
      brandCheckProductName.value = String(item.name || '')
      brandCheckRequestedBrand.value = requestedBrand
      brandActionMode.value = actionMode
      brandCheckMatch.value = result.match
      brandCheckMode.value = result.exists ? 'exists' : 'not_found'
      brandCheckModalOpen.value = true
    } catch (err: any) {
      error.value = err?.data?.statusMessage || err?.message || 'No se pudo verificar la marca del producto.'
    } finally {
      brandCheckLoadingItemId.value = ''
    }
  }

  const onBrandCommit = async (item: QuoteItem, actionMode: BrandActionMode) => {
    closeBrandDropdown(item.id)
    const requestedBrand = normalizeBrand(brandDraftValue(item))
    if (normalizeBrand(item.brand) === requestedBrand) {
      return
    }
    await verifyBrandForItem(item, requestedBrand, actionMode)
  }

  const selectBrandOption = (item: QuoteItem, brand: string | null) => {
    brandDraftByItem[item.id] = brand || ''
    closeBrandDropdown(item.id)
  }

  const addBrandVariantToQuote = async (productId: string, sourceItem: QuoteItem) => {
    const quoteId = String(selectedQuoteId.value || '')
    if (!quoteId) {
      throw new Error('Selecciona una cotización activa.')
    }

    await $fetch(`/api/suppliers/quotes/${quoteId}/items`, {
      method: 'POST',
      body: {
        product_id: productId,
        qty: toQty(sourceItem.qty, 1),
        suggested_qty: Number(sourceItem.suggested_qty || sourceItem.qty || 0),
        unit_name: normalizeUnit(sourceItem.unit_name),
        brand: brandCheckRequestedBrand.value,
        product_name: sourceItem.name,
        sku: brandCheckMatch.value?.sku || null
      }
    })
  }

  const removeQuoteItem = async (itemId: string) => {
    const quoteId = String(selectedQuoteId.value || '')
    if (!quoteId) {
      throw new Error('Selecciona una cotización activa.')
    }
    await $fetch(`/api/suppliers/quotes/${quoteId}/items/${itemId}`, {
      method: 'DELETE'
    })
  }

  const applyBrandActionWithProduct = async (targetProductId: string) => {
    const sourceItem = quoteItems.value.find((row) => row.id === brandCheckItemId.value)
    if (!sourceItem) {
      throw new Error('No se encontró el producto base para procesar la marca.')
    }

    const targetId = String(targetProductId || '').trim()
    if (!targetId) {
      throw new Error('Producto objetivo inválido.')
    }

    if (brandActionMode.value === 'append') {
      await addBrandVariantToQuote(targetId, sourceItem)
      return
    }

    if (String(sourceItem.product_id || '').trim() === targetId) {
      throw new Error('La marca seleccionada corresponde al mismo producto actual.')
    }

    if (quoteItems.value.some((row) => row.id !== sourceItem.id && String(row.product_id || '').trim() === targetId)) {
      throw new Error('La marca objetivo ya existe en esta cotización. Usa "Añadir marca" o ajusta la cantidad existente.')
    }

    await addBrandVariantToQuote(targetId, sourceItem)
    await removeQuoteItem(sourceItem.id)
  }

  const addMatchedProductToQuote = async () => {
    if (brandCheckMode.value !== 'exists' || !brandCheckMatch.value?.id) return
    brandCreateLoading.value = true
    error.value = ''
    try {
      await applyBrandActionWithProduct(String(brandCheckMatch.value.id))
      await reloadDetail()
      message.value =
        brandActionMode.value === 'replace'
          ? `Marca cambiada: ${brandCheckProductName.value} (${brandCheckRequestedBrand.value || 'Sin marca'}).`
          : `Variante agregada: ${brandCheckProductName.value} (${brandCheckRequestedBrand.value || 'Sin marca'}).`
      closeBrandCheckModal()
    } catch (err: any) {
      error.value =
        err?.data?.statusMessage ||
        err?.message ||
        (brandActionMode.value === 'replace'
          ? 'No se pudo cambiar la marca en la cotización.'
          : 'No se pudo agregar la variante a la cotización.')
    } finally {
      brandCreateLoading.value = false
    }
  }

  const createProductWithBrand = async () => {
    if (brandCheckMode.value !== 'not_found') return
    const item = quoteItems.value.find((row) => row.id === brandCheckItemId.value)
    if (!item) {
      closeBrandCheckModal()
      return
    }

    brandCreateLoading.value = true
    error.value = ''
    try {
      const upsert = await $fetch<{ id: string }>('/api/products/catalog-upsert', {
        method: 'POST',
        body: {
          p_id: null,
          p_sku: null,
          p_name: item.name,
          p_unit: item.base_unit || 'unidad',
          p_brand: brandCheckRequestedBrand.value,
          p_category_name: item.category || null,
          p_barcode: null,
          p_active: true,
          p_sale_price: 0,
          p_min_stock: Number(quoteDetail.value?.min_required_units || 0),
          p_currency: 'PEN'
        }
      })

      await applyBrandActionWithProduct(String(upsert.id || ''))
      await reloadDetail()
      message.value =
        brandActionMode.value === 'replace'
          ? `Producto creado y usado para reemplazo: ${item.name} (${brandCheckRequestedBrand.value || 'Sin marca'}).`
          : `Producto creado y agregado: ${item.name} (${brandCheckRequestedBrand.value || 'Sin marca'}).`
      closeBrandCheckModal()
    } catch (err: any) {
      error.value = err?.data?.statusMessage || err?.message || 'No se pudo crear/agregar el producto.'
    } finally {
      brandCreateLoading.value = false
    }
  }

  // A new detail: the dropdown closes and every line's draft starts from its current brand.
  const resetBrandDrafts = (items: QuoteItem[]) => {
    closeBrandDropdown()
    Object.keys(brandDraftByItem).forEach((key) => {
      delete brandDraftByItem[key]
    })
    items.forEach((item) => {
      brandDraftByItem[item.id] = item.brand || ''
    })
  }

  return {
    brandCheckModalOpen,
    brandCheckMode,
    brandCheckProductName,
    brandCheckRequestedBrand,
    brandCheckMatch,
    brandCheckLoadingItemId,
    brandCreateLoading,
    brandActionMode,
    brandMatchAlreadyInQuote,
    brandActionLabel,
    isBrandDropdownOpen,
    brandDraftValue,
    filteredBrandOptionsForItem,
    openBrandDropdown,
    toggleBrandDropdown,
    onBrandInput,
    onBrandBlur,
    onBrandEnter,
    onBrandCommit,
    selectBrandOption,
    closeBrandCheckModal,
    addMatchedProductToQuote,
    createProductWithBrand,
    resetBrandDrafts
  }
}
