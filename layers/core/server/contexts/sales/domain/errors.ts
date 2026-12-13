import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from '../../../shared/domain/errors'

export const unknownPaymentMethod = (method: string) => new ValidationError(`Método de pago no reconocido: ${method}`) // SV16
export const paymentsMismatch = () => new ValidationError('Los pagos no suman el total de la venta') // SV6
export const insufficientCashReceived = () => new ValidationError('El efectivo recibido no cubre el pago')
export const cashSessionRequired = (action = 'cobrar') => new ConflictError(`Abre la caja antes de ${action} en efectivo`, 'cash_session_required') // SV9
export const cashSessionAlreadyOpen = () => new ConflictError('Ya tienes una caja abierta en esta ubicación', 'cash_session_open') // SV13
export const returnExceedsSold = () => new ValidationError('La cantidad devuelta supera lo vendido pendiente') // SV11
export const requestReused = () => new ConflictError('Esta venta ya se registró con otro contenido; actualiza la pantalla antes de cobrar de nuevo', 'request_reused') // SV14
export const emptySale = () => new ValidationError('Agrega productos a la venta')
export const sellerNotAllowed = () => new ForbiddenError('No puedes registrar ventas a nombre de otro vendedor') // SV7
export const sellerInactive = () => new ValidationError('El vendedor no es un miembro activo del negocio') // SV7
export const approvalNotAllowed = () => new ForbiddenError('Solo puedes aprobar como tú mismo y con permiso de aprobación') // SV8
export const noOpenCashSession = () => new ConflictError('No tienes una caja abierta en esta ubicación', 'no_cash_session')
export const orderNotFound = () => new NotFoundError('Pedido no encontrado')
export const orderNotOpen = () => new ConflictError('El pedido ya no está abierto', 'order_not_open')
export const saleNotFound = () => new NotFoundError('Venta no encontrada')
export const saleNotVoidable = () => new ConflictError('Solo se anula una venta emitida y sin devoluciones; usa una devolución', 'sale_not_voidable') // DP6-9
export const cashSessionClosedForVoid = () => new ConflictError('La caja de esta venta ya se cerró: registra una devolución', 'cash_session_closed') // D60
export const returnLineNotFound = () => new ValidationError('La línea no pertenece a esta venta')
