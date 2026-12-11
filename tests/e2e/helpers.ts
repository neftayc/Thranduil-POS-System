import { expect, type Page } from '@playwright/test'
import { createClient } from '@supabase/supabase-js'
import { config } from 'dotenv'

import { E2E_PASSWORD, USERS } from './fixtures/baseline.mjs'

config({ quiet: true })

export type Role = keyof typeof USERS

// Service client for assertions on the local database (never used by the app under test).
export const db = createClient(String(process.env.SUPABASE_URL), String(process.env.SUPABASE_SERVICE_ROLE), {
  auth: { persistSession: false, autoRefreshToken: false }
})

// Against an already seeded local database (no reset), E2E_EMAIL_DOMAIN and E2E_LOGIN_PASSWORD point to its accounts.
const loginEmail = (role: Role) =>
  process.env.E2E_EMAIL_DOMAIN ? USERS[role].email.replace(/@.*/, `@${process.env.E2E_EMAIL_DOMAIN}`) : USERS[role].email

export const signIn = async (page: Page, role: Role) => {
  await page.goto('/login')
  await page.getByPlaceholder('correo@tienda.com').fill(loginEmail(role))
  await page.getByPlaceholder('********').fill(process.env.E2E_LOGIN_PASSWORD || E2E_PASSWORD)
  await page.getByRole('button', { name: 'Ingresar' }).click()
  await expect(page).not.toHaveURL(/\/login/)
}

export const productBySku = async (sku: string) => {
  const { data, error } = await db.from('products').select('id, name, stock_on_hand').eq('sku', sku).single()
  if (error) throw error
  return data
}
