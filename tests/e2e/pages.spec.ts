// F1-T1: every page loads without console errors (owner session, synthetic data).
// Also used by F1-T2 to compare screenshots before and after Tailwind 4.
import { readdirSync } from 'node:fs'
import { expect, test } from '@playwright/test'

import { signIn } from './helpers'

const pagesDir = new URL('../../app/pages/', import.meta.url)
// supplier-quotes only redirects to /stock-ai; login is checked signed out.
const routes = readdirSync(pagesDir)
  .filter((f) => f.endsWith('.vue') && !['supplier-quotes.vue', 'login.vue'].includes(f))
  .map((f) => (f === 'index.vue' ? '/' : `/${f.replace(/\.vue$/, '')}`))
  .sort()

test('login carga sin errores de consola', async ({ page }) => {
  const errors: string[] = []
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto('/login')
  await expect(page.getByRole('button', { name: 'Ingresar' })).toBeVisible()
  expect(errors).toEqual([])
})

test('todas las páginas cargan sin errores de consola (dueño)', async ({ page }) => {
  await signIn(page, 'owner')
  const problems: string[] = []
  for (const route of routes) {
    const errors: string[] = []
    const onConsole = (m: { type(): string; text(): string }) => { if (m.type() === 'error') errors.push(m.text()) }
    const onPageError = (e: Error) => errors.push(e.message)
    page.on('console', onConsole)
    page.on('pageerror', onPageError)
    await page.goto(route)
    await page.waitForLoadState('networkidle')
    await expect(page.locator('#__nuxt')).not.toBeEmpty()
    if (process.env.E2E_SCREENSHOTS) {
      await page.screenshot({ path: `${process.env.E2E_SCREENSHOTS}/${route === '/' ? 'index' : route.slice(1)}.png`, fullPage: true })
    }
    page.off('console', onConsole)
    page.off('pageerror', onPageError)
    if (errors.length) problems.push(`${route}: ${errors.join(' | ')}`)
  }
  expect(problems, problems.join('\n')).toEqual([])
  expect(routes.length).toBeGreaterThanOrEqual(20)
})
