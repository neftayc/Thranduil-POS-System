// Public API of the sales context (F6). Other contexts, routes and tests import only from here.
export * from './domain/errors'
export * from './domain/sale'
export type * from './application/ports'
export * from './application/cash'
export * from './application/orders'
export * from './application/registerSale'
export * from './infrastructure/drizzleDocumentSeries'
export * from './infrastructure/salesPorts'
