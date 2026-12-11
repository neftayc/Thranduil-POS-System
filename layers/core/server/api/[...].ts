import { createError, defineEventHandler } from 'h3'

// Unmatched /api/* paths answer 404 JSON instead of the SPA shell (ssr: false serves index.html for any path).
// Removed endpoints (e.g. the WhatsApp webhook, F0-T2) must look gone to callers and to the F0-T10 sweep.
export default defineEventHandler(() => {
  throw createError({ statusCode: 404, statusMessage: 'Ruta no encontrada' })
})
