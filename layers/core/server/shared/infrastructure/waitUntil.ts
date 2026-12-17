type VercelContext = { get?: () => { waitUntil?: (work: Promise<unknown>) => void } | undefined }

/**
 * Keeps the platform running until `work` settles. Vercel suspends the function once the response is sent, and
 * Nitro's Node entry for Vercel does not connect `event.waitUntil`. Same lookup as `waitUntil` of @vercel/functions;
 * elsewhere that context does not exist and the promise just runs. Failures are the caller's to report.
 */
export const waitUntil = (work: Promise<unknown>): void => {
  const vercel = (globalThis as Record<symbol, unknown>)[Symbol.for('@vercel/request-context')] as VercelContext | undefined
  vercel?.get?.()?.waitUntil?.(work.catch(() => {}))
}
