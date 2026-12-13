import type { Quantity } from '../../../shared/domain/quantity'
import { reservationUnavailable } from '../domain/errors'
import { assertAvailable, assertStockItem } from '../domain/stock'
import type { ReservationPorts, ReservationSource, ReservationSweepPorts } from './ports'

// Persistent reservations (F5-T10): orders and the agent's ventas por confirmar hold their stock here.

export interface ReserveStockInput {
  productId: string
  qty: Quantity
  sourceType: ReservationSource
  sourceId: string
  expiresAt?: Date | null
}

/** INV4: a reservation is created only if `available >= qty`, read under the balance lock (§4.3). */
export const reserveStock = async (ports: ReservationPorts, input: ReserveStockInput) => {
  const location = await ports.repo.defaultLocation()
  const balance = (await ports.repo.lockBalances([input.productId], location)).get(input.productId)!
  assertStockItem(balance.kind)
  assertAvailable(balance.onHand, await ports.reservations.reserved(input.productId, location), input.qty, balance.name)
  const id = await ports.reservations.insert({
    productId: input.productId, locationId: location, qty: input.qty, sourceType: input.sourceType,
    sourceId: input.sourceId, expiresAt: input.expiresAt ?? null
  })
  return { id }
}

const close = (status: 'released' | 'consumed') => async (ports: ReservationPorts, id: string) => {
  if (!(await ports.reservations.close(id, status))) throw reservationUnavailable()
}
export const releaseReservation = close('released')
/** The sale consumes its own reservation (F6). */
export const consumeReservation = close('consumed')

/** Closes every active reservation of a source: an order paid or cancelled, an agent operation confirmed or dropped. */
export const closeReservationsOf = async (
  ports: ReservationPorts, sourceType: ReservationSource, sourceId: string, status: 'released' | 'consumed'
) => {
  for (const id of await ports.reservations.activeOf(sourceType, sourceId)) await close(status)(ports, id)
}

/** Live reservations per product at the main location, without those of `except` (the source being replaced). */
export const reservedByProduct = async (ports: ReservationPorts, except: { sourceType: ReservationSource; sourceId: string } | null = null) =>
  ports.reservations.reservedByProduct(await ports.repo.defaultLocation(), except)

/** Called by the minute sweep: marks the due reservations expired and publishes `ReservationExpired`. */
export const expireReservations = async (ports: ReservationSweepPorts) => {
  const expired = await ports.expireDue()
  for (const r of expired) await ports.publishExpired(r)
  return expired.length
}

/** On hand, reserved and available of a product at the main location. */
export const getStock = async (ports: ReservationPorts, productId: string) => {
  const { onHand, reserved } = await ports.reservations.stock(productId, await ports.repo.defaultLocation())
  return { onHand, reserved, available: onHand.minus(reserved, { allowNegative: true }) }
}
