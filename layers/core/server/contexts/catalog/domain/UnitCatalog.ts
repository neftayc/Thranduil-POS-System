import { unknownUnit } from './errors'

export type Unit = { code: string; label: string; active: boolean }

// Same normalization as normalize_uom_code: lower-case and trimmed.
const norm = (text: string) => text.trim().toLowerCase()

// Snapshot of a business's units. A text resolves to an active unit by code or label, or either plus «s»
// (cajas → caja). «unidades» does not resolve (unidad + s = unidads), exactly as resolve_uom_code today.
export class UnitCatalog {
  constructor(private readonly units: readonly Unit[]) {}

  resolve(text: string | null | undefined): string | null {
    const input = norm(text ?? '')
    if (!input) return null
    const match = this.units.find(
      (u) => u.active && [u.code, norm(u.label), norm(u.label + 's'), u.code + 's'].includes(input)
    )
    return match?.code ?? null
  }

  require(text: string | null | undefined): string {
    const code = this.resolve(text)
    if (!code) throw unknownUnit(text ?? '')
    return code
  }
}
