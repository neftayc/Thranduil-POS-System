import { computed, inject, provide, ref, type InjectionKey } from 'vue'
import { matchesTokensAndFuzzy } from '~/utils/productSearch'

import {
  CUSTOM_REASON,
  HIGH_DIFF_THRESHOLD,
  REASON_PRESETS,
  normalizeNumber,
  normalizeSignedUnits,
  normalizeUnits,
  useCountDrafts
} from './inventory/countDrafts'
import { downloadSessionReport } from './inventory/sessionReport'

// State of the inventory screen (count session, count rows and their adjustments), shared with its components (F9-T11).
export const useInventoryCount = () => {
  // Apply and close are what /api/inventory/apply authorizes (F9-T11): same permission on screen.
  const userSession = useSessionStore()
  const canManage = computed(() => userSession.can('inventory.apply'))

  const products = ref<any[]>([])
  const query = ref('')
  const onlyLowStock = ref(false)
  const onlyChanges = ref(false)
  const message = ref('')
  const loading = ref(false)
  const saving = ref(false)
  const closingSession = ref(false)
  const exportingSession = ref(false)

  const session = ref<any | null>(null)
  const sessionItems = ref<any[]>([])
  const sessionNotes = ref('')
  const closedSummary = ref<any | null>(null)

  const drafts = useCountDrafts(sessionItems)
  const { resetDraft, getDraft, systemStock, nonSellableStock, finalSellableStock, stockDelta, requiresReconfirm, hasRowChanges } = drafts

  const getErrorMessage = (err: any, fallback: string) =>
    err?.data?.statusMessage || err?.message || fallback

  const changedProducts = computed(() => products.value.filter((product) => hasRowChanges(product)))

  const summary = computed(() => {
    const stockUnits = products.value.reduce((sum, p) => sum + systemStock(p), 0)
    const stockValue = products.value.reduce(
      (sum, p) => sum + systemStock(p) * normalizeNumber(p.avg_cost),
      0
    )
    const lowStock = products.value.filter(
      (p) => systemStock(p) <= normalizeUnits(p.min_stock)
    ).length

    return {
      stockUnits,
      stockValue,
      lowStock,
      changedRows: changedProducts.value.length,
      needsReconfirm: changedProducts.value.filter((p) => requiresReconfirm(p) && !getDraft(p).reconfirm).length
    }
  })

  const filteredProducts = computed(() => {
    const term = query.value

    return products.value.filter((product) => {
      const isLow = systemStock(product) <= normalizeUnits(product.min_stock)
      if (onlyLowStock.value && !isLow) return false
      if (onlyChanges.value && !hasRowChanges(product)) return false

      if (!term) return true
      const haystack = `${product.name || ''} ${product.sku || ''} ${product.brand || ''}`
      return matchesTokensAndFuzzy(term, haystack)
    })
  })

  const sessionSummary = computed(() => {
    const applied = sessionItems.value.filter((item) => item.applied)

    const positiveUnits = applied.reduce(
      (sum, item) => sum + Math.max(0, normalizeSignedUnits(item.delta_qty)),
      0
    )
    const negativeUnits = applied.reduce(
      (sum, item) => sum + Math.max(0, -normalizeSignedUnits(item.delta_qty)),
      0
    )
    const nonSellable = applied.reduce(
      (sum, item) => sum + normalizeUnits(item.non_sellable),
      0
    )

    const positiveValue = applied.reduce(
      (sum, item) => sum + Math.max(0, normalizeNumber(item.delta_qty)) * normalizeNumber(item.avg_cost),
      0
    )
    const negativeValue = applied.reduce(
      (sum, item) => sum + Math.max(0, -normalizeNumber(item.delta_qty)) * normalizeNumber(item.avg_cost),
      0
    )

    return {
      adjustedItems: applied.length,
      positiveUnits,
      negativeUnits,
      nonSellable,
      positiveValue,
      negativeValue,
      netUnits: positiveUnits - negativeUnits,
      netValue: positiveValue - negativeValue
    }
  })

  const loadInventory = async (options?: { keepMessage?: boolean }) => {
    loading.value = true
    if (!options?.keepMessage) message.value = ''

    try {
      const res = await $fetch('/api/inventory/page')
      products.value = (res as any)?.products || []
      session.value = (res as any)?.session || null
      sessionItems.value = (res as any)?.sessionItems || []
      sessionNotes.value = session.value?.notes || ''

      products.value.forEach((product) => resetDraft(product))
    } catch (err: any) {
      message.value = getErrorMessage(err, 'No se pudo cargar el inventario.')
    } finally {
      loading.value = false
    }
  }

  const startSession = async () => {
    if (session.value) {
      message.value = `Ya existe una sesión abierta: ${session.value.code}`
      return
    }

    message.value = ''

    try {
      const res = await $fetch('/api/inventory/start', {
        method: 'POST',
        body: {
          notes: String(sessionNotes.value || '').trim() || null
        }
      })

      await loadInventory({ keepMessage: true })
      message.value = (res as any)?.alreadyOpen
        ? `Ya existe una sesión abierta: ${(res as any)?.session?.code}`
        : `Sesión iniciada: ${(res as any)?.session?.code}`
    } catch (err: any) {
      message.value = getErrorMessage(err, 'No se pudo iniciar la sesión.')
    }
  }

  const applyAdjustment = async (product: any, silent = false) => {
    try {
      if (!session.value) {
        message.value = 'Primero inicia una sesión de conteo.'
        return
      }

      const draft = getDraft(product)
      const newStock = normalizeUnits(finalSellableStock(product))
      const delta = stockDelta(product)
      const activeChange = draft.deactivate !== (product.active === false)
      const reasonText = String(draft.reason || '').trim()

      if (delta === 0 && !activeChange) {
        if (!silent) message.value = `Sin cambios para ${product.name}`
        return
      }

      if (!reasonText) {
        message.value = `Debes ingresar motivo del ajuste para ${product.name}.`
        return
      }

      if (requiresReconfirm(product) && !draft.reconfirm) {
        message.value = `Confirma reconteo para ${product.name} (ajuste >= ${HIGH_DIFF_THRESHOLD} unidades).`
        return
      }

      const res = await $fetch('/api/inventory/apply', {
        method: 'POST',
        body: {
          session_id: session.value.id,
          product_id: product.id,
          stock_final: newStock,
          // D59: the stock shown when counting; the server applies the difference to it, not an absolute value.
          system_qty_at_count: systemStock(product),
          non_sellable: nonSellableStock(product),
          reason: reasonText,
          reconfirmed: requiresReconfirm(product) ? draft.reconfirm : false,
          active: !draft.deactivate
        }
      })

      if ((res as any)?.changed && (res as any)?.item) {
        const item = (res as any).item
        const index = sessionItems.value.findIndex((entry) => entry.product_id === product.id)
        if (index >= 0) {
          sessionItems.value[index] = item
        } else {
          sessionItems.value.unshift(item)
        }
      }

      // DP5-3: the non-sellable units leave the stock after the count.
      product.stock_on_hand = Math.max(0, normalizeUnits(newStock - nonSellableStock(product)))
      product.active = !draft.deactivate
      resetDraft(product)

      if (!silent) {
        message.value = `Ajuste aplicado: ${product.name}`
      }
    } catch (err: any) {
      if (!silent) {
        message.value = err?.message || `No se pudo aplicar ajuste en ${product.name}.`
      }
      throw err
    }
  }

  const applySelectedAdjustments = async () => {
    if (!session.value) {
      message.value = 'Primero inicia una sesión de conteo.'
      return
    }

    const targets = changedProducts.value
    if (!targets.length) {
      message.value = 'No hay cambios pendientes por aplicar.'
      return
    }

    if (summary.value.needsReconfirm > 0) {
      message.value = `Hay ${summary.value.needsReconfirm} productos que requieren reconteo confirmado.`
      return
    }

    saving.value = true
    message.value = ''
    let applied = 0

    try {
      for (const product of targets) {
        await applyAdjustment(product, true)
        applied += 1
      }

      message.value = `Ajustes aplicados correctamente (${applied} productos).`
    } catch (err: any) {
      message.value = err?.message || 'No se pudieron aplicar los ajustes.'
    } finally {
      saving.value = false
    }
  }

  const resetAllDrafts = () => {
    products.value.forEach((product) => resetDraft(product))
    message.value = 'Cambios locales reiniciados.'
  }

  const closeSession = async () => {
    if (!session.value) {
      message.value = 'No hay sesión abierta.'
      return
    }

    if (summary.value.changedRows > 0) {
      message.value = 'Aún hay cambios pendientes. Aplica o reinicia antes de cerrar la sesión.'
      return
    }

    closingSession.value = true

    try {
      const res = await $fetch('/api/inventory/close', {
        method: 'POST',
        body: {
          session_id: session.value.id,
          notes: String(sessionNotes.value || '').trim() || null
        }
      })

      closedSummary.value = {
        code: session.value.code,
        closedAt: (res as any)?.closedAt || new Date().toISOString(),
        ...sessionSummary.value
      }

      session.value = null
      sessionItems.value = []
      products.value.forEach((product) => resetDraft(product))
      message.value = 'Sesión cerrada correctamente.'
    } catch (err: any) {
      message.value = err?.message || 'No se pudo cerrar la sesión.'
    } finally {
      closingSession.value = false
    }
  }

  const exportSessionReport = async () => {
    if (!session.value || !sessionItems.value.length) {
      message.value = 'No hay datos de sesión para exportar.'
      return
    }

    exportingSession.value = true

    try {
      downloadSessionReport(session.value, sessionItems.value, products.value)
      message.value = 'Reporte de sesión exportado.'
    } catch (err: any) {
      message.value = err?.message || 'No se pudo exportar el reporte.'
    } finally {
      exportingSession.value = false
    }
  }

  return {
    HIGH_DIFF_THRESHOLD,
    CUSTOM_REASON,
    REASON_PRESETS,
    normalizeUnits,
    canManage,
    products,
    query,
    onlyLowStock,
    onlyChanges,
    message,
    loading,
    saving,
    closingSession,
    exportingSession,
    session,
    sessionNotes,
    closedSummary,
    ...drafts,
    summary,
    filteredProducts,
    sessionSummary,
    loadInventory,
    startSession,
    applyAdjustment,
    applySelectedAdjustments,
    resetAllDrafts,
    closeSession,
    exportSessionReport
  }
}

export type InventoryCountScreen = ReturnType<typeof useInventoryCount>

const INVENTORY_COUNT_KEY: InjectionKey<InventoryCountScreen> = Symbol('inventoryCount')

export const provideInventoryCount = () => {
  const screen = useInventoryCount()
  provide(INVENTORY_COUNT_KEY, screen)
  return screen
}

export const useInventoryCountContext = () => {
  const screen = inject(INVENTORY_COUNT_KEY)
  if (!screen) throw new Error('useInventoryCountContext() needs provideInventoryCount() in the inventory page')
  return screen
}
