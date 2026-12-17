// F2: invitation and account recovery, end to end through the emails caught by the local Mailpit.
import { expect, test, type Browser } from '@playwright/test'

import { signIn } from './helpers'

const MAILPIT = process.env.E2E_MAILPIT_URL || 'http://127.0.0.1:54324/api/v1'

// Link of the latest email sent to `to` (polls until it arrives).
const emailLink = async (to: string, type: 'invite' | 'recovery') => {
  let link = ''
  await expect.poll(async () => {
    const search = await (await fetch(`${MAILPIT}/search?query=${encodeURIComponent(`to:"${to}"`)}`)).json()
    for (const message of search.messages ?? []) {
      const { HTML } = await (await fetch(`${MAILPIT}/message/${message.ID}`)).json()
      const match = String(HTML).match(new RegExp(`href="([^"]+type=${type})"`))
      if (match) return (link = match[1]!.replaceAll('&amp;', '&'))
    }
    return ''
  }, { timeout: 15_000 }).not.toBe('')
  return link
}

// Opens the link without any session and sets a new password on /cuenta/clave.
const setPasswordFrom = async (browser: Browser, link: string, password: string) => {
  const page = await (await browser.newContext()).newPage()
  await page.goto(link)
  await expect(page).toHaveURL(/\/cuenta\/clave$/)
  await page.getByPlaceholder('Mínimo 6 caracteres').fill(password)
  await page.locator('input[type=password]').nth(1).fill(password)
  await page.getByRole('button', { name: 'Guardar y entrar' }).click()
  await expect(page).toHaveURL(/\/$/)
  await page.context().close()
}

test('invitación por correo, enlace de un solo uso y recuperación de contraseña', async ({ page, browser }) => {
  const email = `invitado-${Date.now()}@e2e.test`

  // The owner starts the invitation from the dashboard. The server rejects invalid email independently of the form.
  await signIn(page, 'owner')
  await page.getByRole('link', { name: 'Administración de usuarios', exact: true }).click()
  await expect(page).toHaveURL(/\/users$/)
  const invalidEmail = await page.request.post('/api/admin/create-user', { data: { email: 'sin-dominio', role: 'cashier' } })
  expect(invalidEmail.status()).toBe(400)
  await page.getByPlaceholder('Nombre del empleado').fill('Invitado E2E')
  await page.locator('input[type=email]').fill(email)
  await page.getByRole('button', { name: 'Enviar invitación' }).click()
  await expect(page.getByText('Invitación enviada por correo.')).toBeVisible()
  const membership = page.getByRole('row').filter({ hasText: email })
  await expect(membership.getByText('Pendiente de activar')).toBeVisible()
  await expect(membership.getByRole('button', { name: 'Reenviar invitación' })).toBeVisible()

  const invite = await emailLink(email, 'invite')
  const invited = await (await browser.newContext()).newPage()
  await invited.goto(invite)
  await expect(invited.getByRole('button', { name: 'Aceptar invitación' })).toBeVisible()

  const reused = await (await browser.newContext()).newPage()
  await reused.goto(invite)
  await invited.getByRole('button', { name: 'Aceptar invitación' }).click()
  await expect(invited).toHaveURL(/\/cuenta\/clave$/)
  await expect(membership.getByText('Pendiente de activar')).toBeVisible()

  // The verified email alone cannot open the dashboard, choose a business or load sales.
  await invited.goto('/')
  await expect(invited).toHaveURL(/\/cuenta\/clave$/)
  expect((await invited.request.get('/api/sales')).status()).toBe(403)

  await invited.getByPlaceholder('Mínimo 6 caracteres').fill('clave-invitado-1')
  await invited.locator('input[type=password]').nth(1).fill('clave-invitado-1')
  await invited.getByRole('button', { name: 'Guardar y entrar' }).click()
  await expect(invited).toHaveURL(/\/$/)
  await expect(invited.getByRole('link', { name: 'Caja', exact: true })).toBeVisible()
  await invited.context().close()
  await page.reload()
  await expect(membership.getByRole('cell', { name: 'Activo', exact: true })).toBeVisible()
  const alreadyActive = await page.request.post('/api/admin/create-user', { data: { email, role: 'owner' } })
  expect(await alreadyActive.json()).toMatchObject({ status: 'existing' })
  await page.reload()
  await expect(membership.getByRole('combobox')).toHaveValue('cashier')

  // Just opening the email link does not consume it. The second acceptance is refused.
  await reused.getByRole('button', { name: 'Aceptar invitación' }).click()
  await expect(reused).toHaveURL(/\/login\?enlace=invalido/)
  await expect(reused.getByText('El enlace venció o ya se usó')).toBeVisible()

  // Recovery from the login page, then sign-in with the new password.
  await reused.getByRole('button', { name: '¿Olvidaste tu contraseña?' }).click()
  await reused.getByPlaceholder('correo@tienda.com').fill(email)
  await reused.getByRole('button', { name: 'Enviar enlace' }).click()
  await expect(reused.getByText('te enviamos un enlace')).toBeVisible()
  await setPasswordFrom(browser, await emailLink(email, 'recovery'), 'clave-invitado-2')

  await reused.getByRole('button', { name: 'Volver a ingresar' }).click()
  await reused.getByPlaceholder('correo@tienda.com').fill(email)
  await reused.getByPlaceholder('********').fill('clave-invitado-2')
  await reused.getByRole('button', { name: 'Ingresar' }).click()
  await expect(reused).not.toHaveURL(/\/login/)
})
