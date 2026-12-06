import { createError, defineEventHandler, getRequestHeader } from 'h3'

import { sweepReservations } from '../../../contexts/inventory'
import { dispatchPending, isValidDispatchSecret } from '../../../shared/infrastructure/outbox'

// Called by the pg_cron sweep (through pg_net) and by hand. Allow-listed in the global guard (guardPolicy.ts)
// because it has no user session; it authenticates with the shared secret in `x-outbox-secret` instead.
// The secret lives in OUTBOX_DISPATCH_SECRET (server env) and, for the sweep, in supabase_vault.
export default defineEventHandler(async (event) => {
  if (!isValidDispatchSecret(getRequestHeader(event, 'x-outbox-secret'), process.env.OUTBOX_DISPATCH_SECRET)) {
    throw createError({ statusCode: 401, statusMessage: 'No autorizado' })
  }
  // The same minute tick expires the due reservations first, so their events go out in this dispatch.
  const expiredReservations = await sweepReservations()
  const result = await dispatchPending()
  return { ok: true, expiredReservations, ...result }
})
