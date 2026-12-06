import { ForbiddenError, ValidationError } from '../../../shared/domain/errors'

// Pricing errors. The manual-adjustment messages are the ones create_sale raises today (Phase 6 contrasts them).
export const adjustmentForbidden = () => new ForbiddenError('Tu rol no permite descuento o ajuste manual de precio')
export const adjustmentReasonRequired = () => new ValidationError('Motivo obligatorio para descuento o ajuste manual')
export const invalidPrice = () => new ValidationError('Precio inválido')
export const invalidFinalPrice = () => new ValidationError('Precio final inválido')
export const invalidRule = (reason: string) => new ValidationError(`Regla de precio inválida: ${reason}`)
