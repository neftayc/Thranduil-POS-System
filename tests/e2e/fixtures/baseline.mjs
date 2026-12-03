// F1-T0: synthetic baseline data for the POS end-to-end scenarios.
// Everything is created through the same paths the app uses (Auth admin API and the RPCs), so stock,
// FIFO layers, prices and sales stay consistent. Only reference catalogs are inserted directly.
//
// Test credentials (fake, local only): the three users below share E2E_PASSWORD.
// It refuses to run against anything but a local Supabase.
import { createClient } from '@supabase/supabase-js'

export const E2E_PASSWORD = 'e2e-clave-local-123'
export const USERS = {
  owner: { email: 'dueno@e2e.test', name: 'Dueña E2E', role: 'owner' },
  manager: { email: 'encargado@e2e.test', name: 'Encargado E2E', role: 'manager' },
  cashier: { email: 'cajero@e2e.test', name: 'Cajero E2E', role: 'cashier' }
}

export const PRODUCTS = {
  notebook: { sku: 'E2E-001', name: 'Cuaderno E2E A4 100 hojas', price: 5, cost: 3, stock: 50 },
  pencil: { sku: 'E2E-002', name: 'Lapiz E2E 2B', price: 1.5, cost: 0.8, stock: 100 },
  eraser: { sku: 'E2E-003', name: 'Borrador E2E blanco', price: 1, cost: 0.4, stock: 60 }
}

// Seeded sales (known results): 2 notebooks + 3 pencils = 14.50 (efectivo); 1 eraser + 1 notebook = 6.00 (yape).
export const SEEDED_SALES = [
  { payment: 'efectivo', items: [['notebook', 2], ['pencil', 3]], total: 14.5 },
  { payment: 'yape', items: [['eraser', 1], ['notebook', 1]], total: 6 }
]
export const SEEDED_REVENUE = 20.5
// FIFO cost: 3 notebooks x 3.00 + 3 pencils x 0.80 + 1 eraser x 0.40 = 11.80
export const SEEDED_COST = 11.8

const isLocalUrl = (url) => {
  try {
    const { hostname } = new URL(url)
    return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1'
  } catch {
    return false
  }
}

const must = (label, { data, error }) => {
  if (error) throw new Error(`${label}: ${error.message}`)
  return data
}

export const seedBaseline = async (env = process.env) => {
  const url = String(env.SUPABASE_URL || '')
  const anonKey = String(env.SUPABASE_ANON_KEY || '')
  const serviceKey = String(env.SUPABASE_SERVICE_ROLE || '')
  if (!isLocalUrl(url)) throw new Error(`Los fixtures E2E solo corren contra una Supabase local (SUPABASE_URL=${url || 'vacía'})`)
  if (!anonKey || !serviceKey) throw new Error('Faltan SUPABASE_ANON_KEY o SUPABASE_SERVICE_ROLE')

  const opts = { auth: { persistSession: false, autoRefreshToken: false } }
  const admin = createClient(url, serviceKey, opts)

  const { count, error: countError } = await admin.from('profiles').select('id', { count: 'exact', head: true })
  if (countError) throw new Error(`profiles: ${countError.message}`)
  if (count) throw new Error('La base no está vacía: ejecuta `supabase db reset --local` antes de sembrar la línea base')

  // Reference catalogs (today they come from the production copy; the baseline migration has none).
  must('uom', await admin.from('uom_catalog').insert([
    { code: 'unidad', label: 'Unidad' }, { code: 'docena', label: 'Docena' }, { code: 'caja', label: 'Caja' }
  ]))
  must('payment methods', await admin.from('payment_method_catalog').insert([
    { code: 'efectivo', label: 'Efectivo', sort_order: 1 }, { code: 'yape', label: 'Yape', sort_order: 2 },
    { code: 'tarjeta', label: 'Tarjeta', sort_order: 3 }
  ]))
  must('customer groups', await admin.from('customer_groups').insert([
    { code: 'minorista', label: 'Minorista', sort_order: 1 }, { code: 'mayorista', label: 'Mayorista', sort_order: 2 }
  ]))

  // Users: Auth admin API (sign-up is closed, F0-T4). The trigger creates each profile; the role goes in the business #1 membership (F2).
  const ids = {}
  for (const [key, user] of Object.entries(USERS)) {
    const created = must(`user ${user.email}`, await admin.auth.admin.createUser({
      email: user.email, password: E2E_PASSWORD, email_confirm: true, user_metadata: { full_name: user.name }
    }))
    ids[key] = created.user.id
    must(`membership ${user.email}`, await admin.from('memberships').insert({
      tenant_id: '00000000-0000-0000-0000-000000000001', user_id: created.user.id, role: user.role
    }))
  }

  // The owner runs the business RPCs, exactly like the app does.
  const ownerAuth = createClient(url, anonKey, opts)
  const session = must('owner sign-in', await ownerAuth.auth.signInWithPassword({ email: USERS.owner.email, password: E2E_PASSWORD })).session
  const owner = createClient(url, anonKey, { ...opts, accessToken: async () => session.access_token })

  // Products as saveProduct leaves them (F3-T10: the catalog RPC is gone): row, balance and current retail price.
  const tenant_id = '00000000-0000-0000-0000-000000000001'
  const productIds = {}
  for (const [key, p] of Object.entries(PRODUCTS)) {
    const product_id = must(`product ${p.sku}`, await admin.from('products').insert({
      tenant_id, sku: p.sku, name: p.name, unit: 'unidad', brand: 'E2E', sale_price: p.price, min_stock: 5
    }).select('id').single()).id
    must(`balance ${p.sku}`, await admin.from('inventory_balances').insert({ tenant_id, product_id, min_stock: 5 }))
    must(`price ${p.sku}`, await admin.from('product_prices').insert({ tenant_id, product_id, regular_price: p.price, sale_price: p.price }))
    productIds[key] = product_id
  }

  const supplier = must('supplier', await admin.from('suppliers').insert({ name: 'Proveedor E2E' }).select('id').single())
  must('purchase', await owner.rpc('create_purchase', {
    p_supplier_id: supplier.id,
    p_invoice_no: 'E2E-F001',
    p_items: Object.entries(PRODUCTS).map(([key, p]) => ({ product_id: productIds[key], qty: p.stock, unit_name: 'unidad', cost_unit: p.cost }))
  }))

  for (const sale of SEEDED_SALES) {
    must(`sale ${sale.total}`, await owner.rpc('create_sale', {
      p_customer_id: null,
      p_payment_method: sale.payment,
      p_items: sale.items.map(([key, qty]) => ({ product_id: productIds[key], qty, unit_name: 'unidad' }))
    }))
  }

  return { userIds: ids, productIds, supplierId: supplier.id }
}
