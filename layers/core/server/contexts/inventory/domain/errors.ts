import { ConflictError, ValidationError } from '../../../shared/domain/errors'

// Inventory errors. «Stock insuficiente para …» is the message create_sale raises today.
export const insufficientStock = (product: string) => new ConflictError(`Stock insuficiente para ${product}`, 'insufficient_stock')
export const notAStockItem = (kind: string) =>
  new ValidationError(kind === 'service' ? 'Un servicio no tiene stock' : 'Un kit se mueve por sus componentes')
export const purchaseLayerConsumed = () =>
  new ConflictError('Esta compra ya se vendió o se ajustó en parte: corrige el stock con un ajuste de inventario', 'purchase_consumed')
export const countSessionUnavailable = () => new ValidationError('Sesión no disponible')
export const countReasonRequired = () => new ValidationError('Motivo obligatorio')
export const reservationUnavailable = () => new ConflictError('La reserva ya no está activa', 'reservation_unavailable')
export const invalidMovement = () => new ValidationError('La cantidad debe ser mayor que 0 y el costo no puede ser negativo')
export const invalidTransfer = () => new ValidationError('Elige dos ubicaciones activas y distintas')
