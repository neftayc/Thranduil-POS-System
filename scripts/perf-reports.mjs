// F7-T1: times every report endpoint against the local app with the synthetic volume of scripts/seed-perf.sql.
// LOCAL ONLY. Usage (app running, user created by scripts/seed-perf.sql):
//   PERF_EMAIL=perf@seed.test PERF_PASSWORD=<la del seed local> node scripts/perf-reports.mjs [baseUrl] [runs]
const base = process.argv[2] || 'http://localhost:3000'
const runs = Number(process.argv[3] || 5)
const PERF_UNO = '00000000-0000-0000-0000-0000000000a1'
if (!/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(base)) throw new Error('Solo contra la app local')

const jar = new Map()
const call = async (path, init = {}) => {
  const res = await fetch(base + path, {
    ...init,
    headers: { 'content-type': 'application/json', cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; '), ...init.headers }
  })
  for (const c of res.headers.getSetCookie()) {
    const [pair] = c.split(';')
    const i = pair.indexOf('=')
    jar.set(pair.slice(0, i), pair.slice(i + 1))
  }
  return res
}

const login = await call('/api/auth/sign-in', { method: 'POST', body: JSON.stringify({ email: process.env.PERF_EMAIL, password: process.env.PERF_PASSWORD }) })
if (!login.ok) throw new Error(`Login: ${login.status}`)
const sel = await call('/api/auth/tenant', { method: 'POST', body: JSON.stringify({ tenantId: PERF_UNO }) })
if (!sel.ok) throw new Error(`Negocio: ${sel.status}`)

const endpoints = [
  '/api/dashboard/stats',
  '/api/reports/financial-summary',
  '/api/reports/product-profitability',
  '/api/reports/executive-profitability',
  '/api/reports/sales-restock',
  '/api/reports/school-restock',
  '/api/sales/page',
  '/api/inventory/page',
  '/api/purchases/page'
]
const rows = []
for (const path of endpoints) {
  const times = []
  let status = 0
  let bytes = 0
  for (let i = 0; i < runs; i++) {
    const t = performance.now()
    const res = await call(path)
    bytes = (await res.arrayBuffer()).byteLength
    times.push(performance.now() - t)
    status = res.status
  }
  times.sort((a, b) => a - b)
  rows.push({ endpoint: path, status, 'mediana ms': Math.round(times[Math.floor(times.length / 2)]), 'máx ms': Math.round(times.at(-1)), KB: Math.round(bytes / 1024) })
}
console.table(rows)
