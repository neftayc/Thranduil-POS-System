import { test } from 'vitest'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

// Product selection by CONTEXT (type, features, tolerant brand) over the catalog snapshot. Offline: no database, no OpenAI.
const search = await import('../layers/modules/agent/server/application/productSearch.ts')
const conventions = await import('../layers/modules/agent/server/application/catalogConventions.ts')

const snapshot = JSON.parse(readFileSync(new URL('./fixtures/catalog-snapshot.json', import.meta.url)))
const brands = search.brandVocabulary(snapshot)
const byName = name => snapshot.find(p => p.name === name) || assert.fail(`no existe en el fixture: ${name}`)
const decide = text => search.decideMatch(text, search.retrieveLexical(text, snapshot), brands)
const eligible = d => d.ranked.filter(c => !c.conflicts.length && c.coverage >= 0.6)

// ------------------------------------------------------------ cases from the dry-run (14 nov)

test('«cuaderno marking 100 hojas cuadriculado» → Cuaderno Markin # 100 h (seguridad alta)', () => {
  const d = decide('cuaderno marking 100 hojas cuadriculado')
  assert.equal(d.confidence, 'high')
  assert.equal(d.best.doc.name, 'Cuaderno Markin # 100 h')
})

test('«cuaderno margen cuadriculado» (mal dictado) → Cuaderno Markin #', () => {
  // (the interpreter removes the quantity «dos cuadernos» before the search)
  for (const text of ['cuaderno margen cuadriculado', 'cuaderno margen 100 hojas cuadriculado', 'cuadernos margen 100 hojas cuadriculado']) {
    const d = decide(text)
    assert.equal(d.confidence, 'high', text)
    assert.equal(d.best.doc.name, 'Cuaderno Markin # 100 h', text)
  }
})

test('«cinta marking» → cinta masking: es otro tipo, nunca un cuaderno Markin', () => {
  const d = decide('cinta marking')
  assert.match(d.best.doc.name, /^Cinta Masking|^Cinta masking/)
  assert.ok(eligible(d).every(c => /cinta/i.test(c.doc.name)))
  const markin = d.ranked.find(c => c.doc.name === 'Cuaderno Markin # 100 h')
  assert.ok(!markin || markin.conflicts.some(c => /no cinta/.test(c)), 'un cuaderno queda fuera por tipo')
})

test('«cuaderno 100 hojas cuadriculado» sin marca → duda entre los «#» (no elige al azar)', () => {
  const d = decide('cuaderno 100 hojas cuadriculado')
  assert.equal(d.confidence, 'medium')
  const tied = search.tiedWithBest(d).map(c => c.doc.name)
  assert.ok(tied.length >= 3)
  assert.ok(tied.every(name => /# 100 h/.test(name)), tied.join('; '))
  assert.ok(tied.includes('Cuaderno Markin # 100 h'))
})

test('«cuaderno triple renglón markin» → cuaderno markin triple renglón 100 h', () => {
  const d = decide('cuaderno triple renglón markin')
  assert.equal(d.confidence, 'high')
  assert.equal(d.best.doc.name, 'cuaderno markin triple renglón 100 h')
})

test('«goma de borrar» → borradores, nunca goma en barra (pegamento)', () => {
  const d = decide('goma de borrar')
  assert.ok(d.best)
  assert.equal(byName(d.best.doc.name).category, 'Borrador')
  assert.ok(eligible(d).length >= 2 && eligible(d).every(c => byName(c.doc.name).category === 'Borrador'))
  assert.ok(!eligible(d).some(c => /goma en barra/i.test(c.doc.name)))
})

test('«papel bond a4» → Papel Bond (fixture con los nombres corregidos el 14 nov)', () => {
  const d = decide('papel bond a4')
  assert.equal(d.best.doc.name, 'Papel Bond')
  assert.ok(eligible(d).every(c => /papel bond/i.test(c.doc.name)))
})

test('convenciones: 1x1/2x2 = cuadrimax; # = cuadriculado; cuadrimax ≠ #', () => {
  const d = decide('cuaderno cuadrimax')
  const best = search.tiedWithBest(d)
  assert.equal(d.confidence, 'medium')
  assert.ok(best.length >= 2)
  assert.ok(best.every(c => /1x1|2x2/.test(c.doc.name)), best.map(c => c.doc.name).join('; '))
  assert.equal(decide('papel cuadriculado 1x1').best.doc.name, 'Papel Cuadriculado 1x1')
  const markin = decide('cuaderno markin cuadrimax').ranked.find(c => c.doc.name === 'Cuaderno Markin # 100 h')
  assert.ok(markin.conflicts.some(c => /cuadrimax/.test(c)))
})

test('tolerancia de dictado: marking/margen/markin suenan igual; masking es otra palabra', () => {
  const key = conventions.phoneticKey
  assert.equal(key('marking'), key('markin'))
  assert.equal(key('margen'), key('markin'))
  assert.notEqual(key('masking'), key('markin'))
  assert.equal(search.similarWord('margen', 'markin'), true)
  assert.equal(search.similarWord('masking', 'margen'), false)
})

test('tipo: «cartulinas a colores» nunca propone «Folder a color de cartulina»', () => {
  const d = decide('cartulinas a colores')
  const folder = d.ranked.find(c => c.doc.name === 'Folder a color de cartulina')
  assert.ok(!folder || folder.excluded, 'el folder es de otro tipo')
})

test('dictado en características: «plumones para pisar» → pizarra (o duda entre pizarras), nunca papel con seguridad alta', () => {
  for (const text of ['plumones Faber-Castell para pisar', 'plumones para pisar', 'plumón de pisarra']) {
    const d = decide(text)
    assert.match(d.best.doc.name, /Pizarra/, text)
    if (d.confidence === 'high') assert.ok(!/papel/i.test(d.best.doc.name), text)
    assert.ok(search.tiedWithBest(d).every(c => /Pizarra/.test(c.doc.name)), text)
  }
})
