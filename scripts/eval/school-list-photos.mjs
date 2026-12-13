#!/usr/bin/env node
// F8-T11: measures the photo reading of school lists on the reference set (tests/fixtures/school-lists).
// For each photo it calls /api/utiles/analyze-image and /api/utiles/match like the page does, and scores each
// expected item: «leído» = a line with its keyword and the right quantity; «emparejado» = that line also matched
// the expected product (or none when the catalog does not have it).
//   node scripts/eval/school-list-photos.mjs [baseUrl] [out.json]
// Env: EVAL_EMAIL / EVAL_PASSWORD (default: the seed owner of the local database).
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const base = process.argv[2] || 'http://localhost:3000'
const out = process.argv[3]
const dir = join(import.meta.dirname, '../../tests/fixtures/school-lists')
const norm = (text) => String(text || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

const signIn = await fetch(`${base}/api/auth/sign-in`, {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ email: process.env.EVAL_EMAIL || 'dueno@seed.test', password: process.env.EVAL_PASSWORD || 'seed-clave-local-123' })
})
if (!signIn.ok) throw new Error(`sign-in: ${signIn.status}`)
const cookie = signIn.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ')

const call = async (path, body) => {
  const res = await fetch(`${base}${path}`, { method: 'POST', headers: { cookie, ...(body instanceof FormData ? {} : { 'content-type': 'application/json' }) }, body: body instanceof FormData ? body : JSON.stringify(body) })
  if (!res.ok) throw new Error(`${path}: ${res.status} ${await res.text()}`)
  return res.json()
}

const results = []
for (const file of readdirSync(dir).filter((f) => f.endsWith('.json')).sort()) {
  const list = JSON.parse(readFileSync(join(dir, file), 'utf8'))
  const form = new FormData()
  form.append('image', new Blob([readFileSync(join(dir, file.replace(/\.json$/, '.png')))], { type: 'image/png' }), 'list.png')
  const started = Date.now()
  const { items } = await call('/api/utiles/analyze-image', form)
  const { matched } = items.length ? await call('/api/utiles/match', { items }) : { matched: [] }
  const free = new Set(matched.map((_, i) => i))
  const scored = list.expected.map((exp) => {
    const i = [...free].find((j) => norm(`${matched[j].requested_item} ${matched[j].raw}`).includes(norm(exp.keyword)))
    if (i === undefined) return { ...exp, read: false, matched: false, got: null }
    free.delete(i)
    const line = matched[i]
    const read = Number(line.requested_qty) === exp.quantity
    return { ...exp, read, matched: read && (line.best_match?.sku ?? null) === exp.sku, got: { item: line.requested_item, qty: line.requested_qty, sku: line.best_match?.sku ?? null } }
  })
  const row = {
    list: file.replace(/\.json$/, ''), expected: list.expected.length, lines: matched.length,
    read: scored.filter((s) => s.read).length, matched: scored.filter((s) => s.matched).length,
    extra: free.size, seconds: Math.round((Date.now() - started) / 100) / 10, items: scored,
    extraLines: [...free].map((j) => matched[j].requested_item)
  }
  results.push(row)
  console.log(`${row.list}: leídos ${row.read}/${row.expected} · emparejados ${row.matched}/${row.expected} · líneas extra ${row.extra} · ${row.seconds} s`)
  for (const s of scored.filter((s) => !s.matched)) console.log(`   ✗ ${s.description} ×${s.quantity} (${s.sku}) → ${JSON.stringify(s.got)}`)
}
const total = (key) => results.reduce((sum, r) => sum + r[key], 0)
console.log(`TOTAL: leídos ${total('read')}/${total('expected')} · emparejados ${total('matched')}/${total('expected')} · líneas extra ${total('extra')}`)
if (out) writeFileSync(out, JSON.stringify(results, null, 2))
