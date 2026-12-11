import { reactive, type Ref } from 'vue'

// Draft of each count row (counted, non-sellable, reason, reconfirm) and the stock figures derived from it (F9-T11).

export const HIGH_DIFF_THRESHOLD = 5
export const CUSTOM_REASON = '__custom__'
export const REASON_PRESETS = [
  'Diferencia por conteo físico',
  'Merma por producto dañado',
  'Producto vencido/no vendible',
  'Pérdida o extravío',
  'Error de registro anterior',
  'Ajuste por unidad/empaque'
]

export const normalizeNumber = (value: any) => {
  const num = Number(value)
  return Number.isFinite(num) ? num : 0
}

// F5-T9: counts keep up to 3 decimals (meters, kilos); they were truncated to integers (I2).
export const normalizeUnits = (value: any) => {
  const num = Number(value)
  if (!Number.isFinite(num)) return 0
  return Math.max(0, Math.round(num * 1000) / 1000)
}

export const normalizeSignedUnits = (value: any) => {
  const num = Number(value)
  if (!Number.isFinite(num)) return 0
  return Math.trunc(num)
}

type Draft = {
  counted: number
  damaged: number
  prevDamaged: number
  deactivate: boolean
  reason: string
  reasonSelection: string
  customReason: string
  reconfirm: boolean
  touched: boolean
}

export const useCountDrafts = (sessionItems: Ref<any[]>) => {
  const drafts = reactive<Record<string, Draft>>({})

  const getSessionItem = (productId: string) =>
    sessionItems.value.find((item) => item.product_id === productId)

  const isPresetReason = (reason: string) => REASON_PRESETS.includes(reason)

  const resetDraft = (product: any) => {
    const sessionItem = getSessionItem(product.id)
    const counted = sessionItem ? normalizeUnits(sessionItem.stock_final) : normalizeUnits(product.stock_on_hand)
    const damaged = sessionItem ? normalizeUnits(sessionItem.non_sellable) : 0
    const savedReason = String(sessionItem?.reason || '').trim()
    const reasonSelection = savedReason
      ? (isPresetReason(savedReason) ? savedReason : CUSTOM_REASON)
      : ''
    const customReason = reasonSelection === CUSTOM_REASON ? savedReason : ''

    drafts[product.id] = {
      counted,
      damaged,
      prevDamaged: damaged,
      deactivate: product.active === false,
      reason: savedReason,
      reasonSelection,
      customReason,
      reconfirm: sessionItem?.reconfirmed || false,
      touched: false
    }
  }

  const getDraft = (product: any) => {
    if (!drafts[product.id]) {
      resetDraft(product)
    }
    return drafts[product.id]!
  }

  const markTouched = (product: any) => {
    const draft = getDraft(product)
    draft.touched = true
  }

  const syncReason = (product: any) => {
    const draft = getDraft(product)

    if (draft.reasonSelection === CUSTOM_REASON) {
      draft.reason = String(draft.customReason || '')
    } else {
      draft.reason = String(draft.reasonSelection || '')
      draft.customReason = ''
    }

    draft.touched = true
  }

  const sanitizeDraftUnits = (product: any, field: 'counted' | 'damaged') => {
    const draft = getDraft(product)
    draft[field] = normalizeUnits(draft[field])
    draft.touched = true
  }

  const applyDamagedChange = (product: any) => {
    const draft = getDraft(product)
    const previousDamaged = normalizeUnits(draft.prevDamaged)
    const totalBase = normalizeUnits(draft.counted) + previousDamaged
    const newDamaged = Math.min(normalizeUnits(draft.damaged), totalBase)
    const newCounted = totalBase - newDamaged

    draft.damaged = newDamaged
    draft.counted = newCounted
    draft.prevDamaged = newDamaged
    draft.touched = true
  }

  const systemStock = (product: any) => normalizeUnits(product.stock_on_hand)
  const countedStock = (product: any) => normalizeUnits(getDraft(product).counted)
  const nonSellableStock = (product: any) => normalizeUnits(getDraft(product).damaged)
  const finalSellableStock = (product: any) => countedStock(product)
  const stockDelta = (product: any) => finalSellableStock(product) - systemStock(product)

  const requiresReconfirm = (product: any) => Math.abs(stockDelta(product)) >= HIGH_DIFF_THRESHOLD

  const hasRowChanges = (product: any) => {
    const draft = getDraft(product)
    const changedStock = stockDelta(product) !== 0
    const changedActive = draft.deactivate !== (product.active === false)
    return draft.touched && (changedStock || changedActive)
  }

  return {
    resetDraft,
    getDraft,
    markTouched,
    syncReason,
    sanitizeDraftUnits,
    applyDamagedChange,
    systemStock,
    nonSellableStock,
    finalSellableStock,
    stockDelta,
    requiresReconfirm,
    hasRowChanges
  }
}
