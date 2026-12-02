// Shared numeric coercion for the current server code (F1-T17).
// The nine local copies that existed (suppliers/quotes/*, reports/*-restock, inventory and reports repositories)
// were all `Number(value)` with a non-finite result replaced by a fallback (0 by default); this keeps that
// semantics exactly. It does NOT parse comma decimals: '1,5' is NaN and gives the fallback.
// Money and quantity rules (rounding, scale) live in Money/Quantity (T12), not here.

export const toNumber = (value: unknown, fallback = 0): number => {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : fallback
}
