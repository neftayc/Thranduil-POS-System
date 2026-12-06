import { sql } from 'drizzle-orm'

import { getDb, type Db } from '../../../shared/infrastructure/db/client'
import { eventPublisher } from '../../../shared/infrastructure/outbox'
import { expireReservations } from '../application/reservations'
import type { ExpiredReservation } from '../application/ports'

type Row = { id: string; tenant_id: string; product_id: string; location_id: string; qty_base: string; source_type: string; source_id: string }

/** The minute sweep (F5-T10): expires the due reservations of every business and publishes their events in one transaction. */
export const sweepReservations = (db: Db = getDb()) =>
  db.transaction((tx) => expireReservations({
    async expireDue() {
      const rows = await tx.execute<Row>(sql`select * from public.expire_due_reservations()`)
      return rows.map((r): ExpiredReservation => ({
        id: r.id, tenantId: r.tenant_id, productId: r.product_id, locationId: r.location_id, qty: String(r.qty_base),
        sourceType: r.source_type, sourceId: r.source_id
      }))
    },
    publishExpired: async (r) => void (await eventPublisher.publish(tx, { tenantId: r.tenantId, type: 'ReservationExpired', payload: r }))
  }))
