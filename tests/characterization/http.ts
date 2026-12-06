import type { EventHandler } from 'h3'

// Calls a route handler with a real session of a seed user (the owner of business A by default). Tests stub h3 (tests/stubs/h3.mjs): a
// route is a function over a fake event, as in tests/writeRoutes.test.mjs. Shared by the characterization suites.
export const enabled = Boolean(process.env.DATABASE_URL && process.env.SUPABASE_URL && process.env.SUPABASE_ANON_KEY)

const tokens = new Map<string, Promise<string>>()
const signIn = async (email: string) => {
  const res = await fetch(`${process.env.SUPABASE_URL}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { apikey: String(process.env.SUPABASE_ANON_KEY), 'content-type': 'application/json' },
    // Synthetic users of supabase/seed.sql (local test credentials).
    body: JSON.stringify({ email, password: 'seed-clave-local-123' })
  })
  const body = await res.json()
  if (!body.access_token) throw new Error(`Sin sesión del seed: ${JSON.stringify(body)}`)
  return body.access_token as string
}

export type ApiResult = { status: number; body: Record<string, unknown> }
// Routes take an H3Event; the stubbed h3 only needs the fields of the fake event built here.
export type Route = EventHandler

/** Seed user to call as (default: the owner of business A) and query string of the request. */
export type CallOptions = { as?: string; query?: Record<string, string> }

export const callRoute = async (
  route: Route, body?: unknown, params: Record<string, string> = {}, { as = 'dueno@seed.test', query = {} }: CallOptions = {}
): Promise<ApiResult> => {
  if (!tokens.has(as)) tokens.set(as, signIn(as))
  const event = { cookies: { papeleria_at: await tokens.get(as) }, headers: {}, setCookies: [], query, body, context: { params } }
  try {
    return { status: 200, body: (await route(event as never)) as ApiResult['body'] }
  } catch (err) {
    const { statusCode, statusMessage } = err as { statusCode?: number; statusMessage?: string }
    return { status: statusCode ?? 500, body: { statusMessage } }
  }
}
