import { sanitizeLine, toMoney, toUnits, type ComboComponent, type ComboLine, type ComboPlan } from "./model"

// Ids and starter combos of one planner instance; the sequences live per screen, as they did in the page (F9-T6).
export const createComboFactory = () => {
  let comboSequence = 0
  let componentSequence = 0
  let lineSequence = 0

  const nextComboId = () => {
    comboSequence += 1
    return `combo-${comboSequence}`
  }

  const nextComponentId = () => {
    componentSequence += 1
    return `component-${componentSequence}`
  }

  const nextLineId = () => {
    lineSequence += 1
    return `line-${lineSequence}`
  }

  const createLine = (qtyPerCombo = 1): ComboLine => ({
    id: nextLineId(),
    qtyPerCombo,
    selectedProductId: "",
    search: "",
  })

  const createComponent = (label = "Componente", qtyPerCombo = 1): ComboComponent => ({
    id: nextComponentId(),
    label,
    lines: [createLine(qtyPerCombo)],
  })

  const createCombo = (
    partial?: Partial<Omit<ComboPlan, "id" | "components">> & {
      components?: Array<{ label: string; qtyPerCombo: number }>
    },
  ): ComboPlan => ({
    id: nextComboId(),
    name: partial?.name || `Nuevo combo ${comboSequence}`,
    note: partial?.note || "",
    tone: partial?.tone || "indigo",
    pricingMode: partial?.pricingMode || "plus10",
    absolutePrice: Number(partial?.absolutePrice || 0),
    goalBags: Number(partial?.goalBags || 0),
    plannedBags: Number(partial?.plannedBags || 0),
    components:
      partial?.components?.length
        ? partial.components.map((item) =>
            createComponent(item.label, Number(item.qtyPerCombo || 1)),
          )
        : [createComponent("Componente", 1)],
  })

  const buildStarterCombos = (): ComboPlan[] => [
    createCombo({
      name: "Combo Arranque Escolar",
      note: "3 cuadernos + 2 lapiceros + 1 lápiz + 1 borrador",
      tone: "indigo",
      pricingMode: "absolute",
      absolutePrice: 10,
      goalBags: 30,
      components: [
        { label: "Cuaderno", qtyPerCombo: 3 },
        { label: "Lapicero", qtyPerCombo: 2 },
        { label: "Lápiz", qtyPerCombo: 1 },
        { label: "Borrador", qtyPerCombo: 1 },
      ],
    }),
    createCombo({
      name: "Combo Arte en Remate",
      note: "1 colores x12 + 1 block/cartulinas + 1 regla + 1 tajador",
      tone: "emerald",
      pricingMode: "absolute",
      absolutePrice: 10,
      goalBags: 18,
      components: [
        { label: "Caja de colores", qtyPerCombo: 1 },
        { label: "Block/cartulinas", qtyPerCombo: 1 },
        { label: "Regla 30 cm", qtyPerCombo: 1 },
        { label: "Tajador", qtyPerCombo: 1 },
      ],
    }),
    createCombo({
      name: "Combo Útiles de Rescate",
      note: "4 lapiceros + 2 lápices + 1 liquid paper + 1 goma/silicona",
      tone: "amber",
      pricingMode: "absolute",
      absolutePrice: 5,
      goalBags: 25,
      components: [
        { label: "Lapicero", qtyPerCombo: 4 },
        { label: "Lápiz", qtyPerCombo: 2 },
        { label: "Liquid paper", qtyPerCombo: 1 },
        { label: "Goma/silicona", qtyPerCombo: 1 },
      ],
    }),
    createCombo({
      name: "Paga 3, Lleva 4 (Cuadernos)",
      note: "Paquete de 4 cuadernos en remate",
      tone: "rose",
      pricingMode: "absolute",
      absolutePrice: 15,
      goalBags: 15,
      components: [{ label: "Cuaderno", qtyPerCombo: 4 }],
    }),
  ]

  const sanitizeComponent = (component: ComboComponent) => {
    component.label = String(component.label || "").trim() || "Componente"
    if (!component.lines.length) component.lines.push(createLine(1))
    component.lines.forEach((line) => sanitizeLine(line))
  }

  // Plans as saved by /api/combos/plans back to editable combos; sanitizeCombo needs the loaded products.
  const hydrateComboPlans = (input: any, sanitizeCombo: (combo: ComboPlan) => void): ComboPlan[] => {
    if (!Array.isArray(input)) return []

    return input.map((rawCombo: any, index: number) => {
      const combo = createCombo({
        name: String(rawCombo?.name || `Nuevo combo ${index + 1}`),
        note: String(rawCombo?.note || ""),
        tone: rawCombo?.tone,
        pricingMode: rawCombo?.pricingMode,
        absolutePrice: toMoney(rawCombo?.absolutePrice),
        goalBags: toUnits(rawCombo?.goalBags),
        plannedBags: toUnits(rawCombo?.plannedBags),
        components: [],
      })

      if (typeof rawCombo?.id === "string" && rawCombo.id.trim()) {
        combo.id = rawCombo.id.trim()
      }

      const rawComponents = Array.isArray(rawCombo?.components) ? rawCombo.components : []
      combo.components = rawComponents.length
        ? rawComponents.map((rawComponent: any) => {
            const component = createComponent(String(rawComponent?.label || "Componente"), 1)

            if (typeof rawComponent?.id === "string" && rawComponent.id.trim()) {
              component.id = rawComponent.id.trim()
            }

            const rawLines = Array.isArray(rawComponent?.lines) ? rawComponent.lines : []
            component.lines = rawLines.length
              ? rawLines.map((rawLine: any) => {
                  const line = createLine(Math.max(1, toUnits(rawLine?.qtyPerCombo, 1)))
                  if (typeof rawLine?.id === "string" && rawLine.id.trim()) {
                    line.id = rawLine.id.trim()
                  }
                  line.selectedProductId = String(rawLine?.selectedProductId || "")
                  line.search = String(rawLine?.search || "")
                  sanitizeLine(line)
                  return line
                })
              : [createLine(1)]

            sanitizeComponent(component)
            return component
          })
        : [createComponent("Componente", 1)]

      if (!["indigo", "emerald", "amber", "rose"].includes(combo.tone)) combo.tone = "indigo"
      if (!["base_cost", "plus10", "absolute"].includes(combo.pricingMode)) combo.pricingMode = "plus10"
      sanitizeCombo(combo)
      return combo
    })
  }

  const syncSequencesFromCombos = (combos: ComboPlan[]) => {
    const parseSuffix = (value: string, prefix: string) => {
      const match = new RegExp(`^${prefix}-(\\d+)$`).exec(String(value || ""))
      return match ? Number(match[1]) : 0
    }

    const maxCombo = combos.reduce((max, combo) => Math.max(max, parseSuffix(combo.id, "combo")), 0)
    const maxComponent = combos.reduce((maxComponentId, combo) => {
      const componentMax = combo.components.reduce(
        (maxByCombo, component) => Math.max(maxByCombo, parseSuffix(component.id, "component")),
        0,
      )
      return Math.max(maxComponentId, componentMax)
    }, 0)
    const maxLine = combos.reduce((maxLineId, combo) => {
      const lineMax = combo.components.reduce((maxByCombo, component) => {
        const byComponent = component.lines.reduce(
          (maxByComponent, line) => Math.max(maxByComponent, parseSuffix(line.id, "line")),
          0,
        )
        return Math.max(maxByCombo, byComponent)
      }, 0)
      return Math.max(maxLineId, lineMax)
    }, 0)

    comboSequence = Math.max(comboSequence, maxCombo)
    componentSequence = Math.max(componentSequence, maxComponent)
    lineSequence = Math.max(lineSequence, maxLine)
  }

  return {
    createLine,
    createComponent,
    createCombo,
    buildStarterCombos,
    sanitizeComponent,
    hydrateComboPlans,
    syncSequencesFromCombos,
  }
}
