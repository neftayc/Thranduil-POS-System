// Public API of the sales context (F6). Other contexts, routes and tests import only from here.
export { CASH, assertReturnable, closeCash, settlePayments } from './domain/sale'
export type { CashFlow, PaymentInput } from './domain/sale'
export { DEFAULT_SERIES, nextDocumentNumber } from './infrastructure/drizzleDocumentSeries'
export type { DocType } from './infrastructure/drizzleDocumentSeries'
