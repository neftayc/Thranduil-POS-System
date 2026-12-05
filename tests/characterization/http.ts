import type { EventHandler } from 'h3'

// Calls a route handler with a real session of the seed owner of business A. Tests stub h3 (tests/stubs/h3.mjs): a
// route is a function over a fake event, as in tests/writeRoutes.test.mjs. Shared by the characterization suites.
export const enabled = Boolean(process.env.DATABASE_URL && process.env.SUPABASE_URL && process.env.SUPABASE_ANON_KEY)

let token: Promise<string> | undefined
const signIn = async () => {
  const res = await fetch(`${process.env.SUPABASE_URL}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { apikey: String(process.env.SUPABASE_ANON_KEY), 'content-type': 'application/json' },
    // Synthetic owner of business A (supabase/seed.sql).
    body: JSON.stringify({ email: 'dueno@seed.test', password: 'seed-clave-local-123' })
  })
  const body = await res.json()
  if (!body.access_token) throw new Error(`Sin sesión del seed: ${JSON.stringify(body)}`)
  return body.access_token as string
}

export type ApiResult = { status: number; body: Record<string, unknown> }
// Routes take an H3Event; the stubbed h3 only needs the fields of the fake event built here.
export type Route = EventHandler

export const callRoute = async (route: Route, body?: unknown, params: Record<string, string> = {}): Promise<ApiResult> => {
  token ??= signIn()
  const event = { cookies: { papeleria_at: await token }, headers: {}, setCookies: [], query: {}, body, context: { params } }
  try {
    return { status: 200, body: (await route(event as never)) as ApiResult['body'] }
  } catch (err) {
    const { statusCode, statusMessage } = err as { statusCode?: number; statusMessage?: string }
    return { status: statusCode ?? 500, body: { statusMessage } }
  }
}
