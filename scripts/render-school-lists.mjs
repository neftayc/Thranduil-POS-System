#!/usr/bin/env node
// F8-T11: renders the synthetic reference photos of school lists (tests/fixtures/school-lists/*.json → *.png).
// Each JSON holds the printed lines and the items a correct reading must return. Run: node scripts/render-school-lists.mjs
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from '@playwright/test'

const dir = join(import.meta.dirname, '../tests/fixtures/school-lists')
const escape = (text) => text.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c])

const fonts = {
  printed: "font-family: 'Times New Roman', serif; font-size: 22px;",
  columns: "font-family: Arial, sans-serif; font-size: 19px;",
  handwritten: "font-family: 'Bradley Hand', 'Comic Sans MS', cursive; font-size: 26px; color: #1e3a8a; transform: rotate(-1.5deg);"
}

const page = (list) => `<!doctype html><html><head><meta charset="utf-8"><style>
  body { margin: 0; background: #f4f1ea; }
  .sheet { width: 820px; padding: 48px 56px; background: #fffef8; ${fonts[list.style]}
    background-image: ${list.style === 'handwritten' ? 'repeating-linear-gradient(#fffef8 0 38px, #bcd 38px 39px)' : 'none'}; }
  h1 { font-size: 1.1em; text-align: center; margin: 0 0 24px; }
  h2 { font-size: 1em; text-decoration: underline; margin: 0 0 10px; }
  .cols { display: ${list.style === 'columns' ? 'grid' : 'block'}; grid-template-columns: 1fr 1fr; gap: 32px; }
  li { margin: 6px 0; line-height: 1.45; }
</style></head><body><div class="sheet"><h1>${escape(list.title)}</h1><div class="cols">${list.sections.map((s) =>
  `<section><h2>${escape(s.heading)}</h2><ul>${s.lines.map((l) => `<li>${escape(l)}</li>`).join('')}</ul></section>`).join('')
}</div></div></body></html>`

const browser = await chromium.launch()
const tab = await browser.newPage({ viewport: { width: 900, height: 600 }, deviceScaleFactor: 1.5 })
for (const file of readdirSync(dir).filter((f) => f.endsWith('.json'))) {
  await tab.setContent(page(JSON.parse(readFileSync(join(dir, file), 'utf8'))))
  await tab.locator('.sheet').screenshot({ path: join(dir, file.replace(/\.json$/, '.png')) })
  console.log(file.replace(/\.json$/, '.png'))
}
await browser.close()
