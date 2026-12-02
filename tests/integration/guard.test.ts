// F1-T13: the global guard against a real server, with NO cookie.
//
// How to run (the test is skipped when GUARD_BASE_URL is not set):
//   pnpm build
//   PORT=3200 node .output/server/index.mjs &        # with the repo's .env variables
//   GUARD_BASE_URL=http://localhost:3200 pnpm exec vitest run tests/integration/guard.test.ts
//
// It walks server/api and layers/**/server/api (found on disk, so a new route is covered automatically):
// - allow-listed routes must not be rejected BY THE GUARD (they may still answer 401/503 on their own, e.g. a
//   missing connector token); the guard marks its rejections with data.source = 'guard';
// - every other route, and any unknown /api path, must answer 401 from the guard.
import { readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { describe, expect, it } from 'vitest'

import { PUBLIC_API_PATHS } from '../../layers/core/server/shared/http/guardPolicy'

const BASE = process.env.GUARD_BASE_URL?.replace(/\/+$/, '')
const ROOT = join(import.meta.dirname, '..', '..')
const METHODS = new Set(['get', 'post', 'put', 'patch', 'delete'])
const UUID = '00000000-0000-0000-0000-000000000000'

const walk = (dir: string): string[] => {
  let entries: string[]
  try {
    entries = readdirSync(dir)
  } catch {
    return []
  }
  return entries.flatMap((name) => {
    const full = join(dir, name)
    return statSync(full).isDirectory() ? walk(full) : [full]
  })
}

const apiRoots = [
  join(ROOT, 'server', 'api'),
  ...readdirSync(join(ROOT, 'layers')).map(layer => join(ROOT, 'layers', layer, 'server', 'api'))
]

type Route = { method: string; path: string; file: string }

const discoverRoutes = (): Route[] =>
  apiRoots.flatMap(root =>
    walk(root)
      .filter(file => file.endsWith('.ts') && !file.endsWith('.d.ts'))
      .map((file) => {
        const rel = relative(root, file).replace(/\\/g, '/').replace(/\.ts$/, '')
        const match = rel.match(/^(.*)\.(get|post|put|patch|delete)$/)
        const route = (match ? match[1] : rel).replace(/(^|\/)index$/, '')
        return { method: match ? match[2].toUpperCase() : 'GET', route, file: rel }
      })
      .filter(({ route }) => !route.includes('[...'))
      .map(({ method, route, file }) => ({
        method,
        file,
        path: `/api/${route.replace(/\[[^\]]+\]/g, UUID)}`.replace(/\/$/, '')
      }))
  )

const call = async (method: string, path: string) => {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: { 'content-type': 'application/json' },
    body: method === 'GET' ? undefined : '{}',
    redirect: 'manual'
  })
  const text = await res.text()
  let json: any = null
  try {
    json = JSON.parse(text)
  } catch {
    // not JSON
  }
  return { status: res.status, json }
}

const isPublic = (path: string) => PUBLIC_API_PATHS.includes(path)

describe.skipIf(!BASE)('global guard (no cookie)', () => {
  const routes = discoverRoutes()

  it('the allow-list is exactly the documented one', () => {
    expect([...PUBLIC_API_PATHS].sort()).toEqual(
      [
        '/api/agent/context',
        '/api/agent/identification',
        '/api/agent/identification/approve',
        '/api/agent/identification/lookup',
        '/api/agent/instructions',
        '/api/auth/confirm',
        '/api/auth/recover',
        '/api/auth/sign-in',
        '/api/auth/sign-out',
        '/api/internal/outbox/dispatch'
      ].sort()
    )
  })

  it('discovers the routes on disk and every allow-listed path has a route', () => {
    expect(routes.length).toBeGreaterThan(50)
    for (const path of PUBLIC_API_PATHS) expect(routes.some(route => route.path === path), path).toBe(true)
  })

  it('every route except the allow-list answers 401 from the guard', async () => {
    const failures: string[] = []
    for (const route of routes.filter(r => !isPublic(r.path))) {
      const { status, json } = await call(route.method, route.path)
      if (status !== 401 || json?.data?.source !== 'guard') failures.push(`${route.method} ${route.path} -> ${status}`)
    }
    expect(failures).toEqual([])
  }, 120_000)

  it('allow-listed routes are not rejected by the guard', async () => {
    for (const route of routes.filter(r => isPublic(r.path))) {
      const { json } = await call(route.method, route.path)
      expect(json?.data?.source, `${route.method} ${route.path}`).not.toBe('guard')
    }
  }, 60_000)

  it('unknown /api paths answer 401 without a session (no route enumeration)', async () => {
    for (const path of ['/api/no-existe', '/api/agent/identification/otra', '/api/auth/sign-in/x']) {
      const { status, json } = await call('GET', path)
      expect(status, path).toBe(401)
      expect(json?.data?.source, path).toBe('guard')
    }
  })

  it('path tricks do not open protected routes', async () => {
    for (const path of ['/API/products/search', '/api//products/search', '/api/products/search/', '/api/products/search?x=/api/auth/sign-in']) {
      const { status } = await call('GET', path)
      expect([401, 404], path).toContain(status)
    }
    const encoded = await call('GET', '/api/%61uth/me')
    expect([401, 404]).toContain(encoded.status)
  })

  it('does not touch pages or assets', async () => {
    const res = await fetch(`${BASE}/`)
    expect(res.status).toBe(200)
  })
})
