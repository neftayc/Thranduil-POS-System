import { afterEach, expect, test, vi } from 'vitest'

const agent = vi.hoisted(() => ({ finish: (_result: unknown) => {} }))
vi.mock('../../layers/modules/agent/server/http/agent', () => ({
  requireAgentCredential: async () => {},
  requireSeller: async () => ({ id: 'seller' }),
  getAgentHandler: () => () => new Promise((resolve) => { agent.finish = resolve })
}))

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

test('un pedido que pasa de 8 s responde pending y su trabajo queda registrado en la plataforma', async () => {
  vi.useFakeTimers()
  const { default: handler } = await import('../../layers/modules/agent/server/api/agent/instructions.post')
  const request = {
    protocol: 'yachay-agent/1', type: 'instruction', request_id: '7c1e4b92-3a5d-4f18-9b6e-2d8a0c47e1f3',
    input: { text: '2 cartulinas', locale: 'es-PE' }
  }
  const kept: Promise<unknown>[] = []
  const raw = JSON.stringify(request)
  const event = {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: request, rawBody: raw, context: {} }
  vi.stubGlobal(Symbol.for('@vercel/request-context') as unknown as string, { get: () => ({ waitUntil: (work: Promise<unknown>) => { kept.push(work) } }) })
  const reply = (handler as unknown as (_event: unknown) => Promise<{ status: string }>)(event)
  await vi.advanceTimersByTimeAsync(8000)
  expect((await reply).status).toBe('pending')
  expect(kept).toHaveLength(1)
  agent.finish({ status: 'completed' })
  await expect(kept[0]).resolves.toEqual({ status: 'completed' })
})
