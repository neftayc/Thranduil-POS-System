// F0-T2: unmatched /api/* paths (e.g. the removed WhatsApp webhook) answer 404, not the SPA shell.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { existsSync } from 'node:fs'

const requireNuxt = createRequire(import.meta.resolve('nuxt/package.json'))
const { createJiti } = requireNuxt('jiti')
const h3Stub = new URL('./stubs/h3.mjs', import.meta.url).pathname
const jiti = createJiti(import.meta.url, { alias: { h3: h3Stub } })

test('el catch-all de /api responde 404', async () => {
  const handler = await jiti.import('../server/api/[...].ts', { default: true })
  assert.throws(() => handler({ method: 'POST', path: '/api/webhook/send-message' }), { statusCode: 404 })
})

test('las rutas y utilidades de WhatsApp ya no existen', () => {
  for (const file of [
    'server/api/webhook/send-message.post.ts',
    'server/api/webhook/whatsapp.get.ts',
    'server/api/webhook/whatsapp.post.ts',
    'server/api/webhook/notify-order-ready.post.ts',
    'server/api/utiles/modify-cart.post.ts',
    'server/api/utiles/embed-catalog.post.ts',
    'server/utils/whatsappFormatter.ts',
    'server/utils/whatsappMedia.ts',
    'server/utils/transcribeAudio.ts',
    'server/utils/schoolList.ts'
  ]) {
    assert.equal(existsSync(new URL(`../${file}`, import.meta.url)), false, file)
  }
})
