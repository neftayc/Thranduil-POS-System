import type { Tx } from '../../../shared/infrastructure/unitOfWork'
import type { InventoryPorts } from '../application/ports'
import { makeDrizzleInventoryRepository } from './drizzleInventoryRepository'

/** Ports of inventory on the request's transaction (inside `uow.run`). */
export const makeInventoryPorts = (tx: Tx): InventoryPorts => ({ repo: makeDrizzleInventoryRepository(tx) })
