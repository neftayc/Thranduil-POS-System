// Business-type templates (§8.5, F8-T12): what a new business starts with. Plain data; the agent module is
// switched on apart, never by a template.
export type Labelled = { code: string; label: string }

export type BusinessTemplate = {
  type: string
  name: string
  modules: readonly string[]
  units: readonly Labelled[]
  categories: readonly Labelled[]
  paymentMethods: readonly Labelled[]
  customerGroups: readonly Labelled[]
}

const UNITS: readonly Labelled[] = [
  { code: 'unidad', label: 'Unidad' },
  { code: 'paquete', label: 'Paquete' },
  { code: 'caja', label: 'Caja' },
  { code: 'docena', label: 'Docena' }
]

const PAYMENT_METHODS: readonly Labelled[] = [
  { code: 'efectivo', label: 'Efectivo' },
  { code: 'tarjeta', label: 'Tarjeta' },
  { code: 'transferencia', label: 'Transferencia' },
  { code: 'yape', label: 'Yape/Plin' }
]

// The price rules default to «minorista» (tenant_settings.default_customer_group), so every business has it.
const CUSTOMER_GROUPS: readonly Labelled[] = [
  { code: 'minorista', label: 'Minorista' },
  { code: 'mayorista', label: 'Mayorista' }
]

export const BUSINESS_TEMPLATES: Readonly<Record<string, BusinessTemplate>> = Object.freeze({
  generic: {
    type: 'generic', name: 'Comercio', modules: [], units: UNITS, categories: [],
    paymentMethods: PAYMENT_METHODS, customerGroups: CUSTOMER_GROUPS
  },
  papeleria: {
    type: 'papeleria',
    name: 'Papelería',
    modules: ['papeleria', 'kits'],
    units: UNITS,
    categories: [
      { code: 'cuadernos', label: 'Cuadernos' },
      { code: 'lápices_y_colores', label: 'Lápices y colores' },
      { code: 'lapiceros', label: 'Lapiceros' },
      { code: 'papel', label: 'Papel' },
      { code: 'útiles_escolares', label: 'Útiles escolares' },
      { code: 'pegamentos', label: 'Pegamentos' },
      { code: 'oficina', label: 'Oficina' }
    ],
    paymentMethods: PAYMENT_METHODS,
    customerGroups: CUSTOMER_GROUPS
  }
})

export const businessTemplate = (type: string): BusinessTemplate | undefined => BUSINESS_TEMPLATES[type]
