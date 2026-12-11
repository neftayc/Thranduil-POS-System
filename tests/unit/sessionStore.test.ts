import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { useSessionStore } from '../../layers/core/app/stores/session'
import { effectivePermissions } from '../../layers/core/server/shared/domain/permissions'

const meFor = (role: string) => ({
  user: { id: 'u1', email: `${role}@example.com` },
  role,
  permissions: [...effectivePermissions(role)],
  tenantId: '00000000-0000-0000-0000-000000000001'
})

const httpError = (statusCode: number) => Object.assign(new Error(`HTTP ${statusCode}`), { statusCode })

describe('session store', () => {
  const fetchMock = vi.fn()

  beforeEach(() => {
    fetchMock.mockReset()
    vi.stubGlobal('$fetch', fetchMock)
    setActivePinia(createPinia())
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('calls /api/auth/me once for concurrent and repeated loads', async () => {
    fetchMock.mockResolvedValue(meFor('owner'))
    const session = useSessionStore()

    const results = await Promise.all([session.load(), session.load(), session.load()])
    await session.load() // a later navigation
    await session.load()

    expect(results.every(r => r.status === 'ok')).toBe(true)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0]?.[0]).toBe('/api/auth/me')
    expect(session.user?.email).toBe('owner@example.com')
    expect(session.tenantId).toBe('00000000-0000-0000-0000-000000000001')
  })

  it.each([
    ['owner', 'reports.costs', true],
    ['owner', 'users.manage', true],
    ['manager', 'sales.approve', true],
    ['manager', 'purchases.register', true],
    ['manager', 'reports.costs', false],
    ['manager', 'settings.manage', false],
    ['cashier', 'sales.register', true],
    ['cashier', 'products.edit', false],
    ['cashier', 'sales.approve', false]
  ] as const)('can(): %s / %s -> %s', async (role, permission, expected) => {
    fetchMock.mockResolvedValue(meFor(role))
    const session = useSessionStore()
    await session.load()

    expect(session.role).toBe(role)
    expect(session.can(permission)).toBe(expected)
  })

  it('denies everything before the session is loaded', () => {
    const session = useSessionStore()
    expect(session.can('sales.register')).toBe(false)
  })

  it.each([401, 403])('maps %i to login and does not cache it', async (status) => {
    fetchMock.mockRejectedValue(httpError(status))
    const session = useSessionStore()

    expect(await session.load()).toEqual({ status: 'login' })
    expect(session.isLoaded).toBe(false)
    expect(session.can('sales.register')).toBe(false)
  })

  it('maps 503 and network errors to unavailable, then recovers on retry', async () => {
    fetchMock.mockRejectedValueOnce(httpError(503))
    fetchMock.mockRejectedValueOnce(new TypeError('fetch failed'))
    fetchMock.mockResolvedValueOnce(meFor('manager'))
    const session = useSessionStore()

    expect(await session.load()).toEqual({ status: 'unavailable' })
    expect(await session.load()).toEqual({ status: 'unavailable' })
    expect(await session.load()).toEqual({ status: 'ok' })
    expect(session.can('sales.approve')).toBe(true)
    expect(fetchMock).toHaveBeenCalledTimes(3)
  })

  it('revalidate() reports a business or user switched in another tab, and keeps the context on a 503', async () => {
    fetchMock.mockResolvedValue(meFor('owner'))
    const session = useSessionStore()
    await session.load()
    expect(await session.revalidate()).toEqual({ status: 'ok' })

    fetchMock.mockRejectedValueOnce(httpError(503))
    expect(await session.revalidate()).toEqual({ status: 'unavailable' })
    expect(session.tenantId).toBe('00000000-0000-0000-0000-000000000001')

    fetchMock.mockResolvedValueOnce({ ...meFor('cashier'), tenantId: '00000000-0000-0000-0000-000000000002' })
    expect(await session.revalidate()).toEqual({ status: 'changed' })

    fetchMock.mockRejectedValueOnce(httpError(401))
    expect(await session.revalidate()).toEqual({ status: 'login' })
  })

  it('reset() clears the session so the next load asks again', async () => {
    fetchMock.mockResolvedValueOnce(meFor('owner')).mockResolvedValueOnce(meFor('cashier'))
    const session = useSessionStore()
    await session.load()
    expect(session.can('users.manage')).toBe(true)

    session.reset()
    expect(session.user).toBeNull()
    expect(session.role).toBe('')
    expect(session.can('users.manage')).toBe(false)

    await session.load()
    expect(session.role).toBe('cashier')
    expect(session.can('users.manage')).toBe(false)
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })
})
