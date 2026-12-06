import { applyCountSchema } from '../../../../../shared/schemas/inventory'
import { applyCount, makeCountPorts } from '../../contexts/inventory'
import { Quantity } from '../../shared/domain/quantity'
import { defineApiHandler } from '../../shared/http/defineApiHandler'

// Applies one count line with a relative delta, FIFO and decimals (F5-T9).
export default defineApiHandler({ permission: 'inventory.apply', body: applyCountSchema }, async ({ body, tenantId, uow }) =>
  uow.run((tx) => applyCount(makeCountPorts(tx, tenantId), {
    sessionId: body.session_id,
    productId: body.product_id,
    counted: body.stock_final,
    systemQtyAtCount: body.system_qty_at_count,
    nonSellable: body.non_sellable ?? Quantity.zero(),
    reason: body.reason,
    reconfirmed: body.reconfirmed,
    active: body.active
  })))
