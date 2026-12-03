import { ValidationError } from '../../../shared/domain/errors'

// Catalog errors. The messages are the ones the SQL functions raise today (F3-T4 pins them), so the screens and the
// Excel import keep reading the same text.
export const nameRequired = () => new ValidationError('Nombre obligatorio')
export const unknownUnit = (text: string) => new ValidationError(`Unidad "${text}" no existe en catálogo`)
export const invalidFactor = (unit: string) => new ValidationError(`Factor inválido para unidad "${unit}"`)
export const duplicateUnit = (unit: string) => new ValidationError(`Unidad "${unit}" repetida`)
export const unitNotConfigured = (text: string) => new ValidationError(`Unidad "${text}" no configurada para este producto`)
export const invalidCategory = (name: string) => new ValidationError(`Categoría "${name}" inválida`)
export const invalidAttributes = () => new ValidationError('Atributos no permitidos para este negocio')
export const invalidKit = (reason: string) => new ValidationError(`Kit inválido: ${reason}`)
