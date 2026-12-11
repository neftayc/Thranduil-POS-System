import { test } from 'vitest'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

// Hybrid product matching and catalog answers (offline, no DB/OpenAI).
const search = await import('../layers/modules/agent/server/application/productSearch.ts')
const { matchQuery } = await import('../layers/modules/agent/server/application/prepareSale.ts')
const { makeCatalogAnswerer } = await import('../layers/modules/agent/server/application/catalogAnswers.ts')
const { productDocument } = await import('../layers/modules/agent/server/infrastructure/openaiEmbeddings.ts')

const snapshot = JSON.parse(readFileSync(new URL('./fixtures/catalog-snapshot.json', import.meta.url)))
const brands = search.brandVocabulary(snapshot)
const byName = name => snapshot.find(p => p.name === name)
const decide = text => search.decideMatch(text, search.retrieveLexical(text, snapshot), brands)

// Snapshot-backed catalog with live-like stock/price (the real ones come from Supabase).
const catalogFrom = (docs, overrides = {}) => {
  const products = new Map(docs.map(d => [d.id, { id: d.id, name: d.name, sku: d.sku, brand: d.brand, unit: 'unidad', stock: 20 }]))
  return {
    searchProducts: async text => ({ docs: search.retrieveLexical(text, docs), brands: search.brandVocabulary(docs) }),
    getProducts: async ids => ids.map(id => products.get(id)).filter(Boolean),
    getProduct: async id => products.get(id) || null,
    findProducts: async (_q, sku) => [...products.values()].filter(p => p.sku === sku),
    findCustomers: async () => [],
    customerExists: async () => false,
    paymentMethods: async () => [{ code: 'efectivo', label: 'Efectivo' }, { code: 'yape', label: 'Yape' }],
    quote: async (p, qty, unit) => ({ unit_name: unit || p.unit, price: 4.5, factor: 1, currency: 'PEN' }),
    ...overrides
  }
}
test('caso Markin: «cuaderno markin cuadriculado 100 a4» encuentra el producto con seguridad alta', () => {
  const d = decide('cuaderno markin cuadriculado 100 a4')
  assert.equal(d.confidence, 'high')
  assert.equal(d.best.doc.name, 'Cuaderno Markin # 100 h')
  const reasons = search.reasonsFor(d.best)
  assert.ok(reasons.includes('cuadriculado coincide'))
  assert.ok(reasons.includes('100 coincide'))
  assert.ok(reasons.some(r => /A4 no confirmado/.test(r)), 'avisa que el nombre no dice A4')
})

test('los números y medidas exactas pesan: 50 hojas no es 100 hojas', () => {
  const d = decide('cuaderno markin cuadriculado 50 hojas')
  assert.equal(d.confidence, 'low')
  assert.equal(d.best, null)
  const markin = d.ranked.find(c => c.doc.name === 'Cuaderno Markin # 100 h')
  assert.ok(markin.conflicts.some(c => /50/.test(c)))
})

test('rayado, triple renglón y cuadriculado (#) no se confunden', () => {
  assert.equal(decide('cuaderno markin triple renglon').best.doc.name, 'cuaderno markin triple renglón 100 h')
  assert.equal(decide('cuaderno surco rayado 100 hojas').best.doc.name, 'cuaderno surco rayado 100 h')
  const teens = decide('cuaderno layconsa teens rayado')
  assert.notEqual(teens.confidence, 'high')
})

test('A4/grande y A5/pequeño se tratan como tamaños compatibles o en conflicto', () => {
  assert.equal(decide('cuaderno anillado a4').best.doc.name, 'Cuaderno Anillado A4 100h')
  const small = decide('cuaderno surco pequeño 100h')
  assert.equal(small.confidence, 'high')
  assert.equal(small.best.doc.name, 'cuaderno surco pequeño 100 h')
})

test('la marca pedida descarta otras marcas', () => {
  const d = decide('goma en barra faber castell 40 gramos')
  assert.equal(d.confidence, 'high')
  assert.equal(d.best.doc.brand, 'Faber Castell')
  assert.ok(d.ranked.find(c => c.doc.brand === 'Artesco').conflicts.length > 0)
})

test('empates reales quedan por confirmar (nunca elige al azar)', () => {
  for (const text of ['caja de colores grande x12', 'cuaderno layconsa cuadriculado 100 hojas', 'tomatodo', 'cinta de embalaje grande']) {
    assert.equal(decide(text).confidence, 'medium', text)
  }
})

test('si no existe, lo dice', () => {
  for (const text of ['calculadora casio cientifica', 'mochila escolar']) {
    const d = decide(text)
    assert.equal(d.confidence, 'low', text)
    assert.equal(d.best, null)
  }
})

test('un número que el producto no indica impide la seguridad alta', () => {
  assert.notEqual(decide('goma en barra 15 gramos').confidence, 'high')
})

test('sinónimos aprendidos entran en la búsqueda y deciden', () => {
  const markin = byName('Cuaderno Markin # 100 h')
  const docs = snapshot.map(d => d.id === markin.id ? { ...d, synonyms: ['el markin de siempre'] } : d)
  const d = search.decideMatch('el markin de siempre', search.retrieveLexical('el markin de siempre', docs), brands)
  assert.equal(d.best.doc.id, markin.id)
  assert.equal(d.confidence, 'high')
  assert.ok(d.best.learned)
})

test('el documento del índice no lleva precio ni stock', () => {
  const doc = productDocument({ name: 'Cuaderno Markin # 100 h', brand: 'Layconsa', category: 'Cuaderno', synonyms: ['markin 100 a4'] })
  assert.equal(doc, 'Cuaderno Markin # 100 h. Marca: Layconsa. Categoría: Cuaderno. También: markin 100 a4')
  assert.doesNotMatch(doc, /S\/|precio|stock/i)
})

test('precisión sobre los pedidos de prueba: sin falsos «seguros» y ≥ 90 % resueltos', () => {
  for (const file of ['agent-search-cases.json', 'agent-search-holdout.json']) {
    const cases = JSON.parse(readFileSync(new URL(`./fixtures/${file}`, import.meta.url)))
    let solved = 0, positives = 0
    for (const c of cases) {
      const d = decide(c.text.replace(/^vender\s+/i, ''))
      if (d.confidence === 'high') assert.ok(c.expected.includes(d.best.doc.id) || c.expect !== 'high' && c.expected.length > 0, `${file}: «${c.text}» marcó seguro un producto incorrecto`)
      if (c.expect === 'high') { positives++; if (d.confidence === 'high' && c.expected.includes(d.best.doc.id)) solved++ }
    }
    assert.ok(solved / positives >= 0.9, `${file}: ${solved}/${positives}`)
  }
})

test('preguntas de catálogo: responde con datos reales y dice cuando no hay', async () => {
  const answer = makeCatalogAnswerer(catalogFrom(snapshot))
  const yes = await answer({ intent: 'catalog_query', items: [{ query: 'cuadernos marking cuadriculados', sku: null, quantity: null, unit: null, product_id: null }], payment_method: null, customer_query: null, question: null })
  assert.match(yes.message, /Cuaderno Markin # 100 h \(Layconsa\): S\/ 4\.50 por unidad, quedan 20 unidad/)
  const no = await answer({ intent: 'catalog_query', items: [{ query: 'calculadora casio', sku: null, quantity: null, unit: null, product_id: null }], payment_method: null, customer_query: null, question: null })
  assert.match(no.message, /No encontré «calculadora casio»/)
  assert.equal(no.result.answers[0].found, false)
})

test('preguntas de catálogo: si el precio no está disponible no se inventa', async () => {
  const answer = makeCatalogAnswerer(catalogFrom(snapshot, { quote: async () => { throw new Error('sin precio') } }))
  const result = await answer({ intent: 'catalog_query', items: [{ query: 'cuaderno markin cuadriculado 100', sku: null, quantity: null, unit: null, product_id: null }], payment_method: null, customer_query: null, question: null })
  assert.match(result.message, /precio no disponible/)
})

test('la cantidad que el intérprete dejó al inicio de la query no entra en la búsqueda (no baja la seguridad)', () => {
  assert.equal(matchQuery({ query: 'dos cuadernos markin cuadriculado 100 a4', brand: null }), 'cuadernos markin cuadriculado 100 a4')
  assert.equal(matchQuery({ query: 'media docena de lapiceros', brand: null }), 'lapiceros')
  assert.equal(matchQuery({ query: '100 hojas bond', brand: null }), '100 hojas bond') // a description, kept
  const d = decide(matchQuery({ query: 'dos cuadernos markin cuadriculado 100 a4', brand: null }))
  assert.equal(d.confidence, 'high')
  assert.equal(d.best.doc.name, 'Cuaderno Markin # 100 h')
})

// ------------------------------------------------------------ corrections (independent review, 15 nov)

test('corrección stock: «¿cuántos quedan?» descuenta las unidades reservadas en ventas por confirmar', async () => {
  const markin = byName('Cuaderno Markin # 100 h')
  const ask = { intent: 'catalog_query', items: [{ query: 'cuaderno markin cuadriculado 100', sku: null, quantity: null, unit: null, product_id: null }], payment_method: null, customer_query: null, question: null }
  const base = catalogFrom(snapshot)
  const five = { ...base, getProducts: async ids => (await base.getProducts(ids)).map(p => ({ ...p, stock: p.id === markin.id ? 5 : p.stock })) }
  const held = await makeCatalogAnswerer(five, { reservedStock: async () => new Map([[markin.id, 3]]) })(ask)
  assert.match(held.message, /Cuaderno Markin # 100 h \(Layconsa\): S\/ 4\.50 por unidad, quedan 2 unidad disponibles \(5 en stock, 3 reservadas en ventas por confirmar\)/)
  const row = held.result.answers[0].products.find(p => p.product_id === markin.id)
  assert.deepEqual([row.stock, row.reserved, row.available], [5, 3, 2])
  const all = await makeCatalogAnswerer(five, { reservedStock: async () => new Map([[markin.id, 5]]) })(ask)
  assert.match(all.message, /sin unidades disponibles \(5 en stock, 5 reservadas/)
  // If the reservations cannot be read, it says the number does not discount them (never overstates silently).
  const unknown = await makeCatalogAnswerer(five, { reservedStock: async () => { throw new Error('store') } })(ask)
  assert.match(unknown.message, /quedan 5 unidad en stock \(sin descontar ventas por confirmar\)/)
})
