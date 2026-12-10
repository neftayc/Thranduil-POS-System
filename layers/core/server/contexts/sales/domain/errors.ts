import { ConflictError, ValidationError } from '../../../shared/domain/errors'

export const unknownPaymentMethod = (method: string) => new ValidationError(`Método de pago no reconocido: ${method}`) // SV16
export const paymentsMismatch = () => new ValidationError('Los pagos no suman el total de la venta') // SV6
export const insufficientCashReceived = () => new ValidationError('El efectivo recibido no cubre el pago')
export const cashSessionRequired = () => new ConflictError('Abre la caja antes de cobrar en efectivo', 'cash_session_required') // SV9
export const cashSessionAlreadyOpen = () => new ConflictError('Ya tienes una caja abierta en esta ubicación', 'cash_session_open') // SV13
export const returnExceedsSold = () => new ValidationError('La cantidad devuelta supera lo vendido pendiente') // SV11
