// In-memory StockHolds for the agent tests (the real one is infrastructure/stockHolds.ts, over stock_reservations).
// Same rules: one set per operation (a new hold replaces it) and an expired hold stops counting.
export const makeMemoryHolds = (now = Date.now) => {
  const held = new Map()
  return {
    held,
    reserved: async except => {
      const totals = new Map()
      for (const [id, { reservations, expiresAt }] of held) {
        if (id === except || expiresAt <= now()) continue
        for (const r of reservations) totals.set(r.product_id, (totals.get(r.product_id) || 0) + r.qty)
      }
      return totals
    },
    hold: async (id, reservations, expiresAt) => {
      held.set(id, { reservations, expiresAt })
      return reservations
    },
    release: async id => { held.delete(id) }
  }
}
