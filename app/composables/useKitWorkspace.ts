import { computed, inject, onBeforeUnmount, onMounted, provide, ref, watch, type InjectionKey } from "vue"

import { createComboFactory } from "./combos/factory"
import {
  buildComboMetrics as buildComboMetricsWith,
  buildStockUsageRows,
  comboChecklist,
  formatSavedAt,
  getErrorMessage,
  productHaystack,
  productLabel,
  serializeComboPlans,
  summarizeTotals,
  toMoney,
  toUnits,
  type ComboComponent,
  type ComboLine,
  type ComboMetrics,
  type ComboPlan,
  type ComboSaveState,
  type ProductItem,
  type StockUsageRow,
} from "./combos/model"
import { matchesTokensAndFuzzy } from "~/utils/productSearch"

// State of the kit planner (plans, autosave, metrics and «Convertir en kit»), shared with components/combos (F9-T6).
export const useKitWorkspace = () => {
  const { createLine, createComponent, createCombo, buildStarterCombos, sanitizeComponent, hydrateComboPlans, syncSequencesFromCombos } =
    createComboFactory()

  const loading = ref(false)
  const message = ref("")
  const session = useSessionStore()
  const products = ref<ProductItem[]>([])
  const comboPlans = ref<ComboPlan[]>(buildStarterCombos())
  const activeSearchLineId = ref("")
  const activeComboId = ref("")
  const comboSearch = ref("")
  const comboSaveState = ref<ComboSaveState>("idle")
  const comboLastSavedAt = ref("")
  const combosReadyForAutosave = ref(false)
  const isHydratingCombos = ref(false)
  let comboAutosaveTimer: ReturnType<typeof setTimeout> | null = null
  const convertingKit = ref(false)

  const comboSaveLabel = computed(() => {
    if (comboSaveState.value === "saving") return "Guardando cambios..."
    if (comboSaveState.value === "pending") return "Cambios pendientes de guardar"
    if (comboSaveState.value === "saved") {
      if (comboLastSavedAt.value) return `Guardado: ${comboLastSavedAt.value}`
      return "Cambios guardados"
    }
    if (comboSaveState.value === "error") return "Error al guardar los combos"
    return "Aún no se guardaron cambios"
  })

  const productMap = computed(() => {
    const map = new Map<string, ProductItem>()
    products.value.forEach((product) => map.set(product.id, product))
    return map
  })

  const buildComboMetrics = (combo: ComboPlan) => buildComboMetricsWith(combo, productMap.value)

  const activeProducts = computed(() =>
    products.value
      .filter((product) => product.active !== false)
      .sort((a, b) => {
        const byStock = toUnits(b.stock_on_hand) - toUnits(a.stock_on_hand)
        if (byStock !== 0) return byStock
        return String(a.name || "").localeCompare(String(b.name || ""), "es")
      }),
  )

  const getLineSuggestions = (component: ComboComponent, line: ComboLine) => {
    const searchTerm = String(line.search || "").trim()
    const fallbackTerm = String(component.label || "").trim()
    const term = searchTerm || fallbackTerm

    let rows = activeProducts.value
    if (term) rows = rows.filter((product) => matchesTokensAndFuzzy(term, productHaystack(product)))

    if (!rows.length && searchTerm && fallbackTerm && searchTerm !== fallbackTerm) {
      rows = activeProducts.value.filter((product) =>
        matchesTokensAndFuzzy(fallbackTerm, productHaystack(product)),
      )
    }

    const selected = productMap.value.get(line.selectedProductId)
    if (selected && !rows.some((product) => product.id === selected.id)) {
      rows = [selected, ...rows]
    }

    return rows.slice(0, 10)
  }

  const openLineSearch = (lineId: string) => {
    activeSearchLineId.value = lineId
  }

  const closeLineSearchLater = (lineId: string) => {
    setTimeout(() => {
      if (activeSearchLineId.value === lineId) activeSearchLineId.value = ""
    }, 120)
  }

  const onLineSearchInput = (line: ComboLine) => {
    const selected = productMap.value.get(line.selectedProductId)
    if (selected && line.search.trim() !== productLabel(selected)) {
      line.selectedProductId = ""
    }
    activeSearchLineId.value = line.id
  }

  const selectLineProduct = (line: ComboLine, product: ProductItem) => {
    line.selectedProductId = product.id
    line.search = productLabel(product)
    activeSearchLineId.value = ""
  }

  const clearLineProduct = (line: ComboLine) => {
    line.selectedProductId = ""
    line.search = ""
    activeSearchLineId.value = line.id
  }

  const sanitizeCombo = (combo: ComboPlan) => {
    combo.name = String(combo.name || "").trim() || "Nuevo combo"
    combo.note = String(combo.note || "")
    combo.absolutePrice = toMoney(combo.absolutePrice)
    combo.goalBags = toUnits(combo.goalBags)
    combo.plannedBags = toUnits(combo.plannedBags)
    combo.components.forEach((component) => sanitizeComponent(component))

    const maxPossible = buildComboMetrics(combo).maxPossible
    if (combo.plannedBags > maxPossible) combo.plannedBags = maxPossible
  }

  const persistComboPlans = async () => {
    if (isHydratingCombos.value) return
    if (comboAutosaveTimer) {
      clearTimeout(comboAutosaveTimer)
      comboAutosaveTimer = null
    }

    comboSaveState.value = "saving"
    message.value = ""

    const payload = serializeComboPlans(comboPlans.value)

    try {
      const res = await $fetch<{ ok: boolean; updated_at: string | null }>("/api/combos/plans", {
        method: "PUT",
        body: { combos: payload },
      })

      comboSaveState.value = "saved"
      comboLastSavedAt.value = formatSavedAt(res.updated_at || new Date().toISOString())
    } catch (err: any) {
      comboSaveState.value = "error"
      message.value = getErrorMessage(err, "No se pudieron guardar los combos.")
    }
  }

  const queueComboAutosave = () => {
    if (!combosReadyForAutosave.value || isHydratingCombos.value) return

    comboSaveState.value = "pending"
    if (comboAutosaveTimer) clearTimeout(comboAutosaveTimer)
    comboAutosaveTimer = setTimeout(() => {
      persistComboPlans()
    }, 700)
  }

  const loadSavedComboPlans = async () => {
    message.value = ""
    try {
      const res = await $fetch<{ combos: any[] | null; updated_at: string | null }>("/api/combos/plans")
      if (!Array.isArray(res.combos) || !res.combos.length) {
        comboSaveState.value = "idle"
        syncSequencesFromCombos(comboPlans.value)
        return
      }

      isHydratingCombos.value = true
      comboPlans.value = hydrateComboPlans(res.combos, sanitizeCombo)
      if (!comboPlans.value.length) comboPlans.value = buildStarterCombos()
      syncSequencesFromCombos(comboPlans.value)

      comboLastSavedAt.value = res.updated_at ? formatSavedAt(res.updated_at) : ""
      comboSaveState.value = "saved"
    } catch (err: any) {
      comboSaveState.value = "error"
      message.value = getErrorMessage(err, "No se pudieron cargar los combos guardados.")
    } finally {
      isHydratingCombos.value = false
    }
  }

  /** «Convertir en kit» (F8-T9): the core's saveProduct creates the kit product; its sale discounts the components. */
  const convertToKit = async (metric: ComboMetrics) => {
    const qtyByProduct = new Map<string, number>()
    metric.flatLines.forEach((row) => {
      if (row.product) qtyByProduct.set(row.product.id, (qtyByProduct.get(row.product.id) || 0) + row.quantity)
    })
    if (!qtyByProduct.size) {
      message.value = "Elige al menos un producto para el combo antes de convertirlo en kit."
      return
    }
    if (!confirm(`¿Crear el producto kit «${metric.combo.name}» a ${formatMoney(metric.comboPrice)}?`)) return
    convertingKit.value = true
    message.value = ""
    try {
      await $fetch("/api/products/catalog-upsert", {
        method: "POST",
        body: {
          p_name: metric.combo.name,
          p_item_kind: "kit",
          p_sale_price: metric.comboPrice.toFixed(2),
          p_components: [...qtyByProduct].map(([product_id, qty]) => ({ product_id, qty: String(qty) })),
        },
      })
      message.value = `Kit «${metric.combo.name}» creado. Ya se puede vender en el POS.`
    } catch (err: any) {
      message.value = getErrorMessage(err, "No se pudo crear el kit.")
    } finally {
      convertingKit.value = false
    }
  }

  const addCombo = () => {
    const combo = createCombo()
    comboPlans.value.push(combo)
    activeComboId.value = combo.id
  }

  const removeCombo = (comboId: string) => {
    comboPlans.value = comboPlans.value.filter((combo) => combo.id !== comboId)

    if (!comboPlans.value.length) {
      const combo = createCombo()
      comboPlans.value.push(combo)
    }

    if (activeComboId.value === comboId) activeComboId.value = ""
  }

  const addComponent = (combo: ComboPlan) => {
    combo.components.push(createComponent("Componente", 1))
  }

  const removeComponent = (combo: ComboPlan, componentId: string) => {
    if (combo.components.length <= 1) {
      combo.components = [createComponent("Componente", 1)]
      sanitizeCombo(combo)
      return
    }

    combo.components = combo.components.filter((component) => component.id !== componentId)
    sanitizeCombo(combo)
  }

  const addLine = (component: ComboComponent) => {
    component.lines.push(createLine(1))
  }

  const removeLine = (component: ComboComponent, lineId: string) => {
    if (component.lines.length <= 1) {
      component.lines = [createLine(1)]
      return
    }

    component.lines = component.lines.filter((line) => line.id !== lineId)
  }

  const useStarterCombos = () => {
    comboPlans.value = buildStarterCombos()
    activeComboId.value = ""
  }

  const clearSelections = () => {
    comboPlans.value.forEach((combo) => {
      combo.plannedBags = 0
      combo.components.forEach((component) => {
        component.lines.forEach((line) => {
          line.selectedProductId = ""
          line.search = ""
        })
      })
    })
  }

  const openComboModal = (comboId: string) => {
    activeComboId.value = comboId
  }

  const closeComboModal = () => {
    activeComboId.value = ""
    activeSearchLineId.value = ""
  }

  const comboMetrics = computed(() => comboPlans.value.map((combo) => buildComboMetrics(combo)))

  const filteredComboMetrics = computed(() => {
    const term = String(comboSearch.value || "").trim()
    if (!term) return comboMetrics.value

    return comboMetrics.value.filter((metric) => {
      const checklist = comboChecklist(metric).join(" ")
      const haystack = `${metric.combo.name} ${metric.combo.note} ${checklist}`
      return matchesTokensAndFuzzy(term, haystack)
    })
  })

  const activeCombo = computed(
    () => comboPlans.value.find((combo) => combo.id === activeComboId.value) || null,
  )

  const activeComboMetric = computed(() => {
    if (!activeCombo.value) return null
    return buildComboMetrics(activeCombo.value)
  })

  const totals = computed(() => summarizeTotals(comboMetrics.value))

  const stockUsageRows = computed<StockUsageRow[]>(() => buildStockUsageRows(comboMetrics.value))

  const stockConflicts = computed(() => stockUsageRows.value.filter((row) => row.overflowUnits > 0))

  const clearInvalidSelections = () => {
    const availableIds = new Set(products.value.map((product) => product.id))

    comboPlans.value.forEach((combo) => {
      combo.components.forEach((component) => {
        component.lines.forEach((line) => {
          if (line.selectedProductId && !availableIds.has(line.selectedProductId)) {
            line.selectedProductId = ""
            line.search = ""
          }
        })
      })
    })
  }

  const applySuggestedPlan = () => {
    comboPlans.value.forEach((combo) => {
      const maxPossible = buildComboMetrics(combo).maxPossible
      combo.plannedBags = Math.min(toUnits(combo.goalBags), maxPossible)
    })
  }

  const applyMaxPlan = () => {
    comboPlans.value.forEach((combo) => {
      combo.plannedBags = buildComboMetrics(combo).maxPossible
    })
  }

  // Fills each selected line's search text with its product label and sanitizes every combo.
  const refreshLineLabels = () => {
    comboPlans.value.forEach((combo) => {
      combo.components.forEach((component) => {
        component.lines.forEach((line) => {
          const selected = productMap.value.get(line.selectedProductId)
          if (selected && !line.search.trim()) line.search = productLabel(selected)
        })
      })
      sanitizeCombo(combo)
    })
  }

  const loadProducts = async () => {
    loading.value = true
    message.value = ""

    try {
      const res = await $fetch<{ products: any[] }>("/api/products/page")
      products.value = (res.products || []).map((item: any) => ({
        id: String(item.id || ""),
        sku: item.sku || null,
        name: String(item.name || ""),
        brand: item.brand || null,
        sale_price: toMoney(item.sale_price),
        avg_cost: toMoney(item.avg_cost),
        stock_on_hand: toUnits(item.stock_on_hand),
        active: item.active !== false,
      }))

      clearInvalidSelections()
      refreshLineLabels()
    } catch (err: any) {
      message.value = getErrorMessage(err, "No se pudieron cargar los productos.")
    } finally {
      loading.value = false
    }
  }

  watch(
    comboPlans,
    () => {
      queueComboAutosave()
    },
    { deep: true },
  )

  onMounted(async () => {
    await loadProducts()
    await loadSavedComboPlans()
    refreshLineLabels()
    syncSequencesFromCombos(comboPlans.value)
    combosReadyForAutosave.value = true
  })

  onBeforeUnmount(() => {
    if (comboAutosaveTimer) {
      clearTimeout(comboAutosaveTimer)
      comboAutosaveTimer = null
    }
  })

  return {
    session,
    loading,
    message,
    comboSearch,
    comboSaveState,
    comboSaveLabel,
    activeSearchLineId,
    convertingKit,
    filteredComboMetrics,
    activeCombo,
    activeComboMetric,
    totals,
    stockUsageRows,
    stockConflicts,
    getLineSuggestions,
    openLineSearch,
    closeLineSearchLater,
    onLineSearchInput,
    selectLineProduct,
    clearLineProduct,
    sanitizeCombo,
    persistComboPlans,
    convertToKit,
    addCombo,
    removeCombo,
    addComponent,
    removeComponent,
    addLine,
    removeLine,
    useStarterCombos,
    clearSelections,
    openComboModal,
    closeComboModal,
    applySuggestedPlan,
    applyMaxPlan,
    loadProducts,
  }
}

export type KitWorkspace = ReturnType<typeof useKitWorkspace>

const KIT_WORKSPACE_KEY: InjectionKey<KitWorkspace> = Symbol("kit-workspace")

export const provideKitWorkspace = () => {
  const workspace = useKitWorkspace()
  provide(KIT_WORKSPACE_KEY, workspace)
  return workspace
}

export const useKitWorkspaceContext = () => {
  const workspace = inject(KIT_WORKSPACE_KEY)
  if (!workspace) throw new Error("useKitWorkspaceContext() needs provideKitWorkspace() in the combos page")
  return workspace
}
