import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'

async function mockErpNext(page: Page, permission?: (doctype: string, action: string, docname: string) => boolean | 'error', itemVisible: () => boolean = () => true) {
  await page.route('**/api/**', async (route) => {
    const request = route.request()
    const url = request.url()
    const item = { name: 'ITEM-001', item_code: 'SKU-001', item_name: 'Croquetas Adulto Premium', brand: 'Nupec', item_group: 'Alimento', stock_uom: 'Kg', sales_uom: 'Kg', purchase_uom: 'Bulto', disabled: 0, uoms: [{ uom: 'Kg', conversion_factor: 1 }, { uom: 'Bulto', conversion_factor: 20 }] }
    const profile = { name: 'Caja Demo', company: 'Mauricio Demo', warehouse: 'Almacén Demo', currency: 'MXN', selling_price_list: 'Standard Selling', customer: 'Cliente Mostrador', allow_user_to_edit_rate: 1, payments: [{ mode_of_payment: 'Efectivo', default: 1 }] }
    if (url.includes('frappe.auth.get_logged_user')) return route.fulfill({ json: { message: 'Administrator' } })
    if (url.includes('frappe.client.has_permission')) {
      const args = request.postDataJSON() as { doctype: string; perm_type: string; docname: string }
      const allowed = permission?.(args.doctype, args.perm_type, args.docname) ?? true
      if (allowed === 'error') return route.fulfill({ status: 503, json: { message: 'Permission service unavailable' } })
      return route.fulfill({ json: { message: { has_permission: allowed } } })
    }
    if (url.includes('frappe.client.get_doc_permissions')) return route.fulfill({ json: { message: { permissions: { read: 1, write: 1, create: 1, submit: 1, cancel: 1, amend: 1, delete: 1, print: 1, email: 1 } } } })
    if (url.includes('POS%20Profile?')) return route.fulfill({ json: { data: [profile] } })
    if (url.includes('POS%20Profile/')) return route.fulfill({ json: { data: profile } })
    if (url.includes('POS%20Settings/')) return route.fulfill({ json: { data: { invoice_type: 'Sales Invoice' } } })
    if (url.includes('Customer?')) return route.fulfill({ json: { data: [{ name: 'CUST-001', customer_name: 'Cliente Demo' }] } })
    if (url.includes('POS%20Opening%20Entry?')) return route.fulfill({ json: { data: [] } })
    if (url.includes('POS%20Opening%20Entry/')) return route.fulfill({ json: { data: { name: 'SUP-001', status: 'Open', company: profile.company, pos_profile: profile.name, user: 'Administrator', period_start_date: '2026-10-14T09:00:00.000Z', balance_details: [{ mode_of_payment: 'Efectivo', opening_amount: 100 }] } } })
    if (url.includes('pos_closing_entry.pos_closing_entry.get_invoices')) return route.fulfill({ json: { message: { invoices: [{ name: 'SINV-001', doctype: 'Sales Invoice', posting_date: '2026-10-14', grand_total: 50, net_total: 50, total_qty: 1, total_taxes_and_charges: 0 }], payments: [{ mode_of_payment: 'Efectivo', amount: 50 }], taxes: [] } } })
    if (url.includes('POS%20Closing%20Entry/')) return route.fulfill({ json: { data: { name: 'PCE-001', status: 'Submitted', docstatus: 1 } } })
    if (url.includes('POS%20Closing%20Entry')) return route.fulfill({ json: { data: { name: 'PCE-001' } } })
    if (request.method() === 'POST') return route.fulfill({ status: 200, json: { data: { name: 'SUP-001' } } })
    if (url.includes('/meta')) return route.fulfill({ json: { data: { fields: [] } } })
    if (url.includes('Item%20Barcode')) return route.fulfill({ status: 403, json: { message: 'Forbidden' } })
    if (url.includes('UOM%20Conversion%20Detail')) return route.fulfill({ json: { data: [{ parent: 'ITEM-001', uom: 'Bulto', conversion_factor: 20 }] } })
    if (url.includes('Item%20Price')) return route.fulfill({ json: { data: [{ name: 'PRICE-BUY-001', item_code: 'ITEM-001', price_list: 'Standard Buying', price_list_rate: 100, buying: 1, selling: 0, uom: 'Kg', currency: 'MXN', supplier: 'Proveedor demo' }, { name: 'PRICE-SELL-001', item_code: 'ITEM-001', price_list: 'Standard Selling', price_list_rate: 150, buying: 0, selling: 1, uom: 'Kg', currency: 'MXN' }] } })
    if (url.includes('/api/resource/Item?')) return route.fulfill({ json: { data: itemVisible() ? [item] : [] } })
    if (url.includes('/api/resource/Item/')) return route.fulfill({ json: { data: item } })
    return route.fulfill({ json: { data: [] } })
  })
}

test('preserves the requested page while connecting for the first time', async ({ page }) => {
  await mockErpNext(page)
  await page.goto('/settings?tab=data')
  const fields = page.getByRole('textbox')
  await fields.nth(0).fill('E2E local')
  await fields.nth(1).fill('https://erp.example.test')
  await fields.nth(2).fill('e2e-key')
  await fields.nth(3).fill('e2e-secret')
  await fields.nth(4).fill('e2e-passphrase')
  await page.getByRole('button', { name: 'Cifrar y conectar' }).click()
  await expect(page).toHaveURL(/\/settings\?tab=data$/)
  await expect(page.getByRole('heading', { name: 'Configuración', exact: true })).toBeVisible()
})

test('opens an individually shared item without granting the item list', async ({ page }) => {
  let shared = true
  await mockErpNext(page, (doctype, action, name) => doctype !== 'Item' || action !== 'read' || (shared && name === 'ITEM-001'))
  await createConnection(page)
  await page.goto('/items')
  await expect(page.getByRole('heading', { name: 'Acceso no permitido' })).toBeVisible()
  await page.goto('/items/ITEM-001')
  await expect(page.getByRole('heading', { name: 'Item: ITEM-001' })).toBeVisible()
  await page.goto('/items/OTHER')
  await expect(page.getByRole('heading', { name: 'Acceso no permitido' })).toBeVisible()
  shared = false
  await page.goto('/settings')
  await page.getByRole('button', { name: 'Actualizar permisos' }).click()
  await expect(page.getByText(/Verificados para/)).toBeVisible()
  await page.goto('/items/ITEM-001')
  await expect(page.getByRole('heading', { name: 'Acceso no permitido' })).toBeVisible()
})

test('keeps a shared document closed when its permission check fails and allows retry', async ({ page }) => {
  let unavailable = true
  await mockErpNext(page, (doctype, action, name) => doctype === 'Item' && action === 'read' ? name ? (unavailable ? 'error' : true) : false : true)
  await createConnection(page)
  await page.goto('/items/ITEM-001')
  await expect(page.getByRole('heading', { name: 'No se pudieron verificar los permisos' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Item: ITEM-001' })).toHaveCount(0)
  unavailable = false
  await page.getByRole('button', { name: 'Reintentar' }).click()
  await expect(page.getByRole('heading', { name: 'Item: ITEM-001' })).toBeVisible()
})

test('reuses saved permissions on session restore and checks again only when requested', async ({ page }) => {
  let checks = 0
  await mockErpNext(page, () => { checks++; return true })
  await createConnection(page)
  await page.goto('/settings')
  await expect(page.getByText(/Verificados para/)).toBeVisible()
  const initialChecks = checks
  expect(initialChecks).toBeGreaterThan(0)
  await page.reload()
  await expect(page.getByText(/Verificados para/)).toBeVisible()
  expect(checks).toBe(initialChecks)
  await page.getByRole('tabpanel', { name: 'Cuenta' }).getByRole('button', { name: 'Bloquear sesión' }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Sí, bloquear' }).click()
  await page.getByLabel('Contraseña local').fill('e2e-passphrase')
  await page.getByRole('button', { name: 'Desbloquear', exact: true }).click()
  await expect(page.getByText(/Verificados para/)).toBeVisible()
  expect(checks).toBe(initialChecks)
  await page.getByRole('button', { name: 'Actualizar permisos' }).click()
  await expect.poll(() => checks).toBeGreaterThan(initialChecks)
  await expect(page.getByText(/Verificados para/)).toBeVisible()
})

async function createConnection(page: Page, expectHome = true) {
  await page.goto('/')
  const fields = page.getByRole('textbox')
  await fields.nth(0).fill('E2E local')
  await fields.nth(1).fill('https://erp.example.test')
  await fields.nth(2).fill('e2e-key')
  await fields.nth(3).fill('e2e-secret')
  await fields.nth(4).fill('e2e-passphrase')
  await page.getByRole('button', { name: 'Cifrar y conectar' }).click()
  if (expectHome) await expect(page.getByRole('heading', { name: 'Inicio' })).toBeVisible()
}

async function refreshCatalog(page: Page) {
  await expect(page.getByRole('heading', { name: 'Productos', exact: true })).toBeVisible()
  const actions = page.locator('details.mobile-actions')
  if (await actions.isVisible()) {
    await actions.locator('summary').click()
    await expect(page.getByRole('button', { name: 'Refrescar catálogo' })).toBeVisible()
  }
  await page.getByRole('button', { name: 'Refrescar catálogo' }).click()
}

test('downloads a compact PDF from products, variants and prices using cached catalogs', async ({ page }, testInfo) => {
  await mockErpNext(page)
  await createConnection(page)
  await page.goto('/items')
  await refreshCatalog(page)

  async function openMobileActions() {
    const mobileActions = page.locator('details.mobile-actions')
    if (await mobileActions.isVisible() && !(await mobileActions.evaluate((element) => (element as HTMLDetailsElement).open))) {
      await mobileActions.locator('summary').click()
      await expect(mobileActions).toHaveAttribute('open', '')
    }
  }

  async function downloadCurrentCatalog() {
    await openMobileActions()
    await page.getByRole('button', { name: 'Exportar PDF' }).click()
    await expect(page.getByText(/\d+ (?:fila incluida|filas incluidas|row included|rows included)/)).toBeVisible()
    await expect(page.getByRole('checkbox', { name: 'Incluir imágenes guardadas' })).not.toBeChecked()
    await expect(page.getByRole('checkbox', { name: 'Incluir productos deshabilitados' })).not.toBeChecked()
    await page.screenshot({ path: `/private/tmp/mauricio-catalog-pdf-sheet-${testInfo.project.name}.png` })
    const downloadPromise = page.waitForEvent('download')
    await page.getByRole('button', { name: 'Descargar PDF' }).click()
    const download = await downloadPromise
    const path = await download.path()
    expect(path).toBeTruthy()
    const bytes = await readFile(path!)
    expect(bytes.subarray(0, 5).toString()).toBe('%PDF-')
    await expect(page.getByText('PDF descargado.', { exact: true })).toBeVisible()
    await page.getByRole('button', { name: 'Cancelar' }).click()
  }

  await downloadCurrentCatalog()
  await page.goto('/variants')
  await expect(page.getByRole('heading', { name: 'Variantes' })).toBeVisible()
  await downloadCurrentCatalog()
  await page.goto('/prices')
  await expect(page.getByRole('heading', { name: 'Precios por producto' })).toBeVisible()
  await openMobileActions()
  await page.getByRole('button', { name: 'Refrescar precios' }).click()
  await downloadCurrentCatalog()
})

test('shows active products by default and includes disabled products when requested', async ({ page }, testInfo) => {
  await mockErpNext(page)
  await page.route(/\/api\/resource\/Item\?/, async (route) => {
    await route.fulfill({ json: { data: [
      { name: 'ACTIVE-1', item_code: 'ACTIVE-1', item_name: 'Producto activo', disabled: 0 },
      { name: 'DISABLED-1', item_code: 'DISABLED-1', item_name: 'Producto deshabilitado', disabled: 1 },
    ] } })
  })
  await page.route(/\/api\/resource\/Item%20Price(?:\?|$)/, async (route) => {
    await route.fulfill({ json: { data: [
      { name: 'PRICE-A', item_code: 'ACTIVE-1', price_list: 'Standard Selling', selling: 1, price_list_rate: 10 },
      { name: 'PRICE-D', item_code: 'DISABLED-1', price_list: 'Standard Selling', selling: 1, price_list_rate: 20 },
    ] } })
  })
  await createConnection(page)
  await page.goto('/items')
  await refreshCatalog(page)
  await expect(page.getByText('Producto activo').filter({ visible: true }).first()).toBeVisible()
  await expect(page.getByText('Producto deshabilitado').filter({ visible: true })).toHaveCount(0)
  await page.keyboard.press('Control+k')
  const globalSearch = page.getByRole('dialog')
  await globalSearch.locator('input').fill('Producto')
  await expect(globalSearch.getByText('Producto activo').first()).toBeVisible()
  await expect(globalSearch.getByText('Producto deshabilitado')).toHaveCount(0)
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: /Filtros/ }).filter({ visible: true }).click()
  await page.getByRole('combobox', { name: 'Estado' }).click()
  await page.getByRole('option', { name: 'Activos y deshabilitados' }).click()
  await page.getByRole('button', { name: 'Listo' }).click()
  await expect(page.getByText('Producto deshabilitado').filter({ visible: true }).first()).toBeVisible()
  await page.reload()
  await expect(page.getByText('Producto deshabilitado').filter({ visible: true }).first()).toBeVisible()
  await page.screenshot({ path: `/private/tmp/mauricio-active-${testInfo.project.name}.png`, fullPage: true })
  await page.goto('/variants')
  await expect(page.getByText('Producto activo').filter({ visible: true }).first()).toBeVisible()
  await expect(page.getByText('Producto deshabilitado').filter({ visible: true })).toHaveCount(0)
  await page.getByRole('combobox', { name: 'Estado' }).click()
  await page.getByRole('option', { name: 'Activos y deshabilitados' }).click()
  await expect(page.getByText('Producto deshabilitado').filter({ visible: true }).first()).toBeVisible()
  await page.screenshot({ path: `/private/tmp/mauricio-variants-${testInfo.project.name}.png`, fullPage: true })
  await page.goto('/prices')
  await expect(page.getByRole('heading', { name: 'Precios por producto' })).toBeVisible()
  const actions = page.locator('details.mobile-actions')
  if (await actions.isVisible()) await actions.locator('summary').click()
  await page.getByRole('button', { name: 'Refrescar precios' }).filter({ visible: true }).click()
  await expect(page.getByText('Producto activo').filter({ visible: true }).first()).toBeVisible()
  await expect(page.getByText('Producto deshabilitado').filter({ visible: true })).toHaveCount(0)
  await page.getByRole('button', { name: /Filtros/ }).filter({ visible: true }).click()
  await page.getByRole('combobox', { name: 'Estado' }).click()
  await page.getByRole('option', { name: 'Activos y deshabilitados' }).click()
  await page.keyboard.press('Escape')
  await expect(page.getByText('Producto deshabilitado').filter({ visible: true }).first()).toBeVisible()
})

test('filters disabled suppliers and inventory by default', async ({ page }, testInfo) => {
  await mockErpNext(page)
  await page.route(/\/api\/resource\/(Supplier|Company|Warehouse|Bin)\?/, async (route) => {
    const resource = decodeURIComponent(new URL(route.request().url()).pathname.split('/').pop() || '')
    const data: Record<string, unknown[]> = {
      Supplier: [{ name: 'SUP-A', supplier_name: 'Proveedor activo', disabled: 0 }, { name: 'SUP-D', supplier_name: 'Proveedor deshabilitado', disabled: 1 }],
      Company: [{ name: 'Empresa demo', default_currency: 'MXN' }],
      Warehouse: [{ name: 'Almacén demo', company: 'Empresa demo', disabled: 0, is_group: 0 }],
      Bin: [{ name: 'BIN-A', item_code: 'ACTIVE-1', warehouse: 'Almacén demo', actual_qty: 5 }, { name: 'BIN-D', item_code: 'DISABLED-1', warehouse: 'Almacén demo', actual_qty: 3 }],
    }
    await route.fulfill({ json: { data: data[resource] ?? [] } })
  })
  await page.route(/\/api\/resource\/Item\?/, async (route) => route.fulfill({ json: { data: [
    { name: 'ACTIVE-1', item_name: 'Producto activo', disabled: 0, is_stock_item: 1 },
    { name: 'DISABLED-1', item_name: 'Producto deshabilitado', disabled: 1, is_stock_item: 1 },
  ] } }))
  await createConnection(page)
  await page.goto('/suppliers')
  await expect(page.getByRole('heading', { name: 'Proveedores' })).toBeVisible()
  const actions = page.locator('details.mobile-actions')
  if (await actions.isVisible()) await actions.locator('summary').click()
  await page.getByRole('button', { name: 'Refrescar proveedores' }).filter({ visible: true }).click()
  await expect(page.getByText('Proveedor activo')).toBeVisible()
  await expect(page.getByText('Proveedor deshabilitado')).toHaveCount(0)
  await page.getByRole('checkbox', { name: 'Activos y deshabilitados' }).check()
  await expect(page.getByText('Proveedor deshabilitado')).toBeVisible()
  await page.screenshot({ path: `/private/tmp/mauricio-suppliers-${testInfo.project.name}.png`, fullPage: true })
  await page.goto('/stock')
  await expect(page.getByText('Producto activo').first()).toBeVisible()
  await expect(page.getByText('Producto deshabilitado')).toHaveCount(0)
  await page.getByRole('checkbox', { name: 'Activos y deshabilitados' }).click()
  await expect(page.getByRole('checkbox', { name: 'Activos y deshabilitados' })).toBeChecked()
  await expect(page.getByText('Producto deshabilitado').first()).toBeVisible()
  await expect(page.getByRole('link', { name: 'Ajustar Producto deshabilitado' })).toHaveCount(0)
  await page.screenshot({ path: `/private/tmp/mauricio-stock-${testInfo.project.name}.png`, fullPage: true })
})

test('opens a product in ERPNext from its record without leaving the workspace', async ({ page, context }, testInfo) => {
  await mockErpNext(page)
  await context.route('https://erp.example.test/app/**', (route) => route.fulfill({ status: 200, contentType: 'text/html', body: '<title>ERPNext</title>' }))
  await createConnection(page)
  await page.goto('/items')
  await refreshCatalog(page)
  const link = page.getByRole('link', { name: 'Abrir en ERPNext: ITEM-001' }).filter({ visible: true })
  await expect(link).toHaveAttribute('href', 'https://erp.example.test/app/item/ITEM-001')
  await link.scrollIntoViewIfNeeded()
  const popupPromise = page.waitForEvent('popup')
  await link.click()
  const popup = await popupPromise
  await expect(popup).toHaveURL('https://erp.example.test/app/item/ITEM-001')
  await expect(page).toHaveURL(/\/items$/)
  await page.goto('/pos')
  if (testInfo.project.name === 'mobile') await page.locator('details.mobile-actions summary').click()
  await page.getByRole('button', { name: 'Abrir turno' }).click()
  const posLink = page.locator('.pos-product-card').getByRole('link', { name: 'Abrir en ERPNext: ITEM-001' }).filter({ visible: true })
  await expect(posLink).toHaveAttribute('href', 'https://erp.example.test/app/item/ITEM-001')
  await posLink.scrollIntoViewIfNeeded()
})

test('refreshes permissions and blocks direct access until ERPNext grants it', async ({ page }) => {
  let itemRead = false
  await mockErpNext(page, (doctype, action) => doctype !== 'Item' || action !== 'read' || itemRead)
  await createConnection(page)
  await page.goto('/items')
  await expect(page.getByRole('heading', { name: 'Acceso no permitido' })).toBeVisible()
  await page.goto('/settings')
  await expect(page.getByRole('heading', { name: 'Permisos de ERPNext' })).toBeVisible()
  itemRead = true
  await page.getByRole('button', { name: 'Actualizar permisos' }).click()
  await expect(page.getByText(/Verificados para/)).toBeVisible()
  await page.goto('/items')
  await expect(page.getByRole('heading', { name: 'Productos', exact: true })).toBeVisible()
})

test('keeps protected routes closed if permission refresh fails', async ({ page }) => {
  let unavailable = true
  await mockErpNext(page, () => unavailable ? 'error' : true)
  await createConnection(page, false)
  await expect(page.getByRole('heading', { name: 'No se pudieron verificar los permisos' })).toBeVisible()
  await page.goto('/items')
  await expect(page.getByRole('heading', { name: 'No se pudieron verificar los permisos' })).toBeVisible()
  await page.goto('/settings')
  await expect(page.getByText(/Permission service unavailable/)).toBeVisible()
  unavailable = false
  await page.getByRole('button', { name: 'Actualizar permisos' }).click()
  await expect(page.getByText(/Verificados para/)).toBeVisible()
})

test('keeps a read-only sales user from creating a sales order', async ({ page }) => {
  await mockErpNext(page, (doctype, action) => doctype !== 'Sales Order' || action !== 'create')
  await createConnection(page)
  await page.goto('/pos/ventas')
  await expect(page.getByRole('heading', { name: 'Ventas del día' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Nueva venta' }).first()).toBeDisabled()
  await page.goto('/pos/ventas/nueva')
  await expect(page.getByRole('heading', { name: 'Acceso no permitido' })).toBeVisible()
})

test('does not show records removed from ERPNext access after permissions refresh', async ({ page }) => {
  let visible = true
  await mockErpNext(page, undefined, () => visible)
  await createConnection(page)
  await page.goto('/items')
  await refreshCatalog(page)
  await expect(page.locator('a.product-table-title:visible').filter({ hasText: 'Croquetas Adulto Premium' }).first()).toBeVisible()
  visible = false
  await page.goto('/settings')
  await page.getByRole('button', { name: 'Actualizar permisos' }).click()
  await expect(page.getByText(/Verificados para/)).toBeVisible({ timeout: 20_000 })
  await page.goto('/items')
  await expect(page.getByText('Croquetas Adulto Premium', { exact: true })).toHaveCount(0)
})

test('refreshing permissions closes revoked access in another open tab', async ({ page, context }) => {
  let itemRead = true
  const permission = (doctype: string, action: string) => doctype !== 'Item' || action !== 'read' || itemRead
  await mockErpNext(page, permission)
  await createConnection(page)
  const second = await context.newPage()
  await mockErpNext(second, permission)
  await second.goto('/items')
  await expect(second.getByRole('heading', { name: 'Productos', exact: true })).toBeVisible()
  itemRead = false
  await page.goto('/settings')
  await page.getByRole('button', { name: 'Actualizar permisos' }).click()
  await expect(second.getByRole('heading', { name: 'Acceso no permitido' })).toBeVisible({ timeout: 20_000 })
})

test('restores a saved cart with a customer beyond the first page and preserves it after access is revoked', async ({ page }, testInfo) => {
  let itemVisible = true
  await mockErpNext(page, undefined, () => itemVisible)
  await page.route('**/api/resource/Customer?*', async (route) => {
    const start = Number(new URL(route.request().url()).searchParams.get('limit_start'))
    const data = start === 0
      ? Array.from({ length: 500 }, (_, index) => ({ name: `C-${String(index).padStart(3, '0')}`, customer_name: `Cliente ${index}` }))
      : start === 500 ? [{ name: 'C-later', customer_name: 'Cliente posterior' }] : []
    await route.fulfill({ json: { data } })
  })
  await createConnection(page)
  await page.goto('/items')
  await refreshCatalog(page)
  await expect(page.locator('a.product-table-title:visible').first()).toBeVisible()
  const scope = await page.evaluate(async () => {
    const profileId = JSON.parse(localStorage.getItem('mauricio-erpnext:active-session')!).profileId as string
    const scope = `${profileId}::Caja Demo`
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('mauricio-erpnext-pos-local', 1)
      request.onupgradeneeded = () => request.result.createObjectStore('carts', { keyPath: 'profileId' })
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction('carts', 'readwrite')
      transaction.objectStore('carts').put({ profileId: scope, schemaVersion: 1, activeCartId: null, current: { customer: 'C-later', lines: [{ itemCode: 'ITEM-001', itemName: 'Nombre anterior', qty: 2, rate: 50, uom: 'Kg' }] }, carts: [] })
      transaction.oncomplete = () => resolve()
      transaction.onerror = () => reject(transaction.error)
    })
    database.close()
    return scope
  })
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Productos', exact: true })).toBeVisible()
  await page.goto('/pos')
  if (testInfo.project.name === 'mobile') await page.locator('details.mobile-actions summary').click()
  await page.getByRole('button', { name: 'Abrir turno' }).click()
  if (testInfo.project.name === 'mobile') await page.getByRole('tab', { name: /Carrito/ }).click()
  await expect(page.locator('.pos-cart-line')).toContainText('Croquetas Adulto Premium')
  await expect(page.getByRole('combobox', { name: 'Buscar cliente' })).toHaveValue('Cliente posterior')
  await expect.poll(async () => page.evaluate(async (key) => {
    const database = await new Promise<IDBDatabase>((resolve, reject) => { const request = indexedDB.open('mauricio-erpnext-pos-local'); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error) })
    const record = await new Promise<{ current: { customer: string } }>((resolve, reject) => { const request = database.transaction('carts').objectStore('carts').get(key); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error) })
    database.close()
    return record.current.customer
  }, scope)).toBe('C-later')
  itemVisible = false
  await page.goto('/settings')
  await page.getByRole('button', { name: 'Actualizar permisos' }).click()
  await expect(page.getByText(/Verificados para/)).toBeVisible()
  await page.goto('/pos')
  await expect(page.getByText(/No se pudieron verificar los productos o clientes de los carritos guardados/)).toBeVisible()
  await expect.poll(async () => page.evaluate(async (key) => {
    const database = await new Promise<IDBDatabase>((resolve, reject) => { const request = indexedDB.open('mauricio-erpnext-pos-local'); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error) })
    const record = await new Promise<{ current: { customer: string; lines: Array<{ itemCode: string }> } }>((resolve, reject) => { const request = database.transaction('carts').objectStore('carts').get(key); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error) })
    database.close()
    return [record.current.customer, record.current.lines[0]?.itemCode]
  }, scope)).toEqual(['C-later', 'ITEM-001'])
})

test.describe('responsive navigation and empty states', () => {
  test.beforeEach(async ({ page }) => {
    await mockErpNext(page)
  })

  test('shares the active eight-hour session with a new tab', async ({ page, context }) => {
    await createConnection(page)
    const newTab = await context.newPage()
    await mockErpNext(newTab)
    await newTab.goto('/')
    await expect(newTab.getByRole('heading', { name: 'Inicio' })).toBeVisible()
    await expect(newTab.getByRole('button', { name: 'Cifrar y conectar' })).toHaveCount(0)

    const mobileMenu = page.getByRole('button', { name: 'Menú' })
    if (await mobileMenu.isVisible()) await mobileMenu.click()
    await page.getByRole('button', { name: 'Bloquear sesión' }).click()
    await page.getByRole('alertdialog').getByRole('button', { name: 'Sí, bloquear' }).click()
    await expect(newTab.getByRole('button', { name: 'Desbloquear', exact: true })).toBeVisible()
  })

  test('mobile uses compact navigation and keeps pages inside the viewport', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'mobile', 'Este caso corresponde al proyecto móvil')
    await createConnection(page)
    await page.goto('/items')
    await expect(page.getByRole('button', { name: 'Menú' })).toBeVisible()
    await expect(page.getByRole('navigation', { name: 'Navegación principal' })).toHaveCount(0)
    await expect(page.locator('.workspace-navigation-tabs')).toBeVisible()
    await expect(page.getByRole('tab', { name: 'Productos' })).toHaveAttribute('aria-selected', 'true')
    await expect(page.getByRole('combobox', { name: 'Sección de Catálogo' })).toHaveCount(0)
    await page.getByRole('tab', { name: 'Precios' }).click()
    await expect(page).toHaveURL(/\/prices$/)
    await page.goto('/items')
    await expect(page.getByRole('heading', { name: 'Productos', exact: true })).toBeVisible()

    await page.getByRole('button', { name: 'Menú' }).click()
    await expect(page.getByRole('navigation', { name: 'Navegación principal' })).toBeVisible()
    const menuLayout = await page.evaluate(() => {
      const menu = document.querySelector('.mobile-navigation')
      return { height: menu?.getBoundingClientRect().height ?? 0, viewport: window.innerHeight, bodyOverflow: document.body.style.overflow }
    })
    expect(menuLayout.height).toBeGreaterThanOrEqual(menuLayout.viewport)
    expect(menuLayout.bodyOverflow).toBe('hidden')
    const adminToggle = page.getByRole('button', { name: 'Expandir Administración' })
    if (await adminToggle.isVisible()) await adminToggle.click()
    const scrollLayout = await page.evaluate(() => {
      const menu = document.querySelector<HTMLElement>('.mobile-navigation-menu')
      if (!menu) return { clientHeight: 0, scrollHeight: 0, scrollTop: 0 }
      menu.scrollTo({ top: menu.scrollHeight })
      return { clientHeight: menu.clientHeight, scrollHeight: menu.scrollHeight, scrollTop: menu.scrollTop }
    })
    expect(scrollLayout.scrollHeight).toBeGreaterThanOrEqual(scrollLayout.clientHeight)
    if (scrollLayout.scrollHeight > scrollLayout.clientHeight) expect(scrollLayout.scrollTop).toBeGreaterThan(0)
    await expect(page.getByRole('link', { name: 'DocTypes' })).toBeVisible()
    const variantsLink = page.getByRole('link', { name: 'Variantes' })
    if (!(await variantsLink.isVisible())) await page.getByRole('button', { name: 'Expandir Catálogo' }).click()
    await variantsLink.click()
    await expect(page).toHaveURL(/\/variants$/)
    await expect(page.getByRole('button', { name: 'Menú' })).toBeVisible()

    const dimensions = await page.evaluate(() => ({ body: document.body.scrollWidth, viewport: window.innerWidth }))
    expect(dimensions.body).toBeLessThanOrEqual(dimensions.viewport + 1)

    await page.goto('/pos/ventas')
    await expect(page.getByRole('tab', { name: 'Ventas del día' })).toHaveAttribute('aria-selected', 'true')
    await page.getByRole('tab', { name: 'Turnos' }).click()
    await expect(page).toHaveURL(/\/pos\/turnos$/)
  })

  test('imports shared credentials, pre-fills the form, and removes secrets from the URL', async ({ page }) => {
    await page.goto('/#share=eyJiYXNlVXJsIjoiaHR0cHM6Ly9lcnAuZXhhbXBsZS50ZXN0IiwibGFiZWwiOiJFbmxhY2UgY29tcGFydGlkbyIsImFwaUtleSI6ImUyZS1rZXkiLCJhcGlTZWNyZXQiOiJlMmUtc2VjcmV0In0')
    await expect(page.getByRole('textbox').nth(0)).toHaveValue('Enlace compartido')
    await expect(page.getByRole('textbox').nth(1)).toHaveValue('https://erp.example.test')
    await expect(page.getByRole('textbox').nth(2)).toHaveValue('e2e-key')
    await expect(page).not.toHaveURL(/api_secret/)
    await page.getByRole('textbox').nth(4).fill('e2e-passphrase')
    await page.getByRole('button', { name: 'Cifrar y conectar' }).click()
    await expect(page.getByRole('heading', { name: 'Inicio' })).toBeVisible()
  })

  test('mobile routes remain usable screen by screen', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'mobile', 'Este caso corresponde al proyecto móvil')
    await createConnection(page)
    await page.goto('/items')
    await refreshCatalog(page)
    await expect(page.getByText('Croquetas Adulto Premium', { exact: true }).first()).toBeVisible()
    await expect(page.getByRole('article').filter({ hasText: 'Croquetas Adulto Premium' })).toBeVisible()
    await expect(page.getByRole('article').getByText('Margen', { exact: true })).toBeVisible()
    await expect(page.getByRole('article').getByText('$50.00', { exact: true })).toBeVisible()
    await page.goto('/prices')
    await expect(page.getByRole('heading', { name: 'Precios por producto' })).toBeVisible()
    await page.getByRole('textbox', { name: 'Buscar precios por producto' }).fill('Croquetas')
    await page.getByRole('button', { name: 'Buscar precios por producto' }).click()
    await expect(page.getByText('Croquetas Adulto Premium')).toBeVisible()
    const pricesFilter = page.getByRole('button', { name: 'Filtros de precios' })
    await expect(pricesFilter).toHaveAttribute('aria-expanded', 'false')
    await pricesFilter.click()
    await expect(page.getByRole('heading', { name: 'Filtros de Precios' })).toBeVisible()
    await page.getByRole('combobox', { name: 'Marca' }).click()
    await page.getByRole('option', { name: 'Nupec' }).click()
    await expect(page.getByText('Croquetas Adulto Premium')).toBeVisible()
    await page.locator('input[aria-label="Precio mínimo"]:visible').last().fill('151')
    await expect(page.getByText('No hay productos para la búsqueda actual.')).toBeVisible()
    await page.locator('input[aria-label="Precio mínimo"]:visible').last().fill('100')
    await expect(page.getByText('Croquetas Adulto Premium')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('heading', { name: 'Filtros de Precios' })).toBeHidden()
    await page.getByRole('textbox', { name: 'Buscar precios por producto' }).fill('producto que no existe')
    await page.getByRole('button', { name: 'Buscar precios por producto' }).click()
    await expect(page.getByText('No hay productos para la búsqueda actual.')).toBeVisible()
    await page.getByRole('textbox', { name: 'Buscar precios por producto' }).fill('Croquetas')
    await page.getByRole('button', { name: 'Buscar precios por producto' }).click()
    await page.getByRole('button', { name: 'Agregar precio' }).first().click()
    await expect(page.locator('h1').filter({ hasText: 'Agregar precio' })).toBeVisible()
    await expect(page.getByLabel('Precio *')).toBeVisible()

    const workspaceRoutes = [
      ['/items', 'Productos'],
      ['/prices', 'Precios'],
      ['/stock', 'Inventario'],
      ['/stock/reconciliation', 'Reconciliación'],
      ['/pos/ventas', 'Ventas del día'],
      ['/pos/turnos', 'Turnos'],
    ] as const
    for (const [path, label] of workspaceRoutes) {
      await page.goto(path)
      await expect(page.locator('.workspace-navigation-tabs')).toBeVisible()
      await expect(page.getByRole('tab', { name: label })).toHaveAttribute('aria-selected', 'true')
      const dimensions = await page.evaluate(() => ({ body: document.body.scrollWidth, viewport: window.innerWidth }))
      expect(dimensions.body, `${path} has horizontal page overflow`).toBeLessThanOrEqual(dimensions.viewport + 1)
    }

    const routes = [
      ['/items', 'Productos'],
      ['/variants', 'Variantes'],
      ['/prices', 'Precios por producto'],
      ['/suppliers', 'Proveedores'],
      ['/doctypes', 'DocTypes'],
      ['/settings', 'Configuración'],
    ] as const

    for (const [path, heading] of routes) {
      await page.goto(path)
      await expect(page.getByRole('heading', { name: heading, exact: true })).toBeVisible()
      await expect(page.locator('.page-header')).toBeVisible()
      await expect(page.locator('.page-header')).toHaveCSS('position', 'static')
      if (['/items', '/suppliers'].includes(path)) await expect(page.locator('.page-header-toolbar')).toBeVisible()
      if (path === '/suppliers') {
        await page.getByRole('textbox', { name: 'Buscar proveedores' }).fill('demo')
        await page.getByRole('button', { name: 'Buscar proveedores' }).click()
      }
      const dimensions = await page.evaluate(() => ({ body: document.body.scrollWidth, viewport: window.innerWidth }))
      expect(dimensions.body, `${path} has horizontal page overflow`).toBeLessThanOrEqual(dimensions.viewport + 1)
      if (path !== '/settings') await expect(page.locator('.mobile-actions')).toBeVisible()
    }

    await page.goto('/pos/ventas')
    await expect(page.locator('.page-header-mobile-primary')).toBeVisible()
    await expect(page.locator('.page-header-mobile-primary .button')).toHaveCSS('min-height', '44px')

    await page.goto('/items')
    for (const button of await page.locator('.segmented-control button').all()) await expect(button).toHaveCSS('min-height', '44px')

    await page.goto('/variants')
    await expect(page.getByRole('button', { name: 'Desplegar variantes' })).toBeDisabled()
    for (const button of await page.locator('.variant-node-actions .button').all()) await expect(button).toHaveCSS('min-height', '44px')
  })

  test('tablet keeps the compact workspace usable without page overflow', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'tablet', 'Este caso corresponde al proyecto tablet')
    await createConnection(page)
    await page.goto('/items')
    await expect(page.getByRole('heading', { name: 'Productos', exact: true })).toBeVisible()
    await expect(page.locator('.mobile-navigation')).toBeVisible()
    for (const path of ['/items', '/prices', '/variants', '/stock', '/stock/reconciliation', '/pos/ventas', '/pos/turnos']) {
      await page.goto(path)
      const dimensions = await page.evaluate(() => ({ body: document.body.scrollWidth, viewport: window.innerWidth }))
      expect(dimensions.body, `${path} has horizontal page overflow`).toBeLessThanOrEqual(dimensions.viewport + 1)
    }
  })

  test('desktop preserves the sidebar and compact actions stay hidden', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'Este caso corresponde al proyecto de escritorio')
    await createConnection(page)
    await page.goto('/items')
    await expect(page.locator('.app-sidebar')).toBeVisible()
    await expect(page.locator('.workspace-navigation-tabs')).toBeVisible()
    await expect(page.getByRole('tab', { name: 'Productos' })).toHaveAttribute('aria-selected', 'true')
    await expect(page.getByRole('combobox', { name: 'Sección de Catálogo' })).toHaveCount(0)
    await expect(page.locator('.app-sidebar .app-brand-name')).toHaveText('Mauricio')
    await expect(page.getByText('Conexión activa')).toBeVisible()
    await expect(page.getByRole('link', { name: 'Productos' })).toBeVisible()
    await expect(page.locator('.app-sidebar-settings-link')).toBeVisible()
    await expect(page.locator('.app-sidebar-settings-link')).toHaveAttribute('href', '/settings')
    await expect(page.locator('.mobile-actions')).toBeHidden()
    await expect(page.getByRole('button', { name: 'Bloquear sesión' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Activar modo oscuro' })).toBeVisible()
    await page.getByRole('button', { name: 'Activar modo oscuro' }).click()
    await expect(page.locator('html')).toHaveAttribute('data-color-mode', 'dark')
    await expect(page.getByRole('button', { name: 'Activar modo claro' })).toBeVisible()
    await page.getByRole('button', { name: 'Activar modo claro' }).click()
    await expect(page.locator('html')).toHaveAttribute('data-color-mode', 'light')
    await page.getByRole('button', { name: 'Expandir Administración' }).click()
    await page.getByRole('navigation', { name: 'Navegación principal' }).getByRole('link', { name: 'Configuración' }).click()
    await expect(page.getByRole('heading', { name: 'Configuración' })).toBeVisible()
    await page.getByRole('tab', { name: 'Datos' }).click()
    await expect(page.getByRole('heading', { name: 'Cachés y último fetch' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Productos' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Refrescar todo' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Contraer barra lateral' })).toBeVisible()
    await page.getByRole('button', { name: 'Contraer barra lateral' }).click()
    await expect(page.getByRole('button', { name: 'Expandir barra lateral' })).toBeVisible()
    await expect(page.locator('.app-shell-sidebar-collapsed')).toBeVisible()
    await expect(page.locator('.app-sidebar-settings-link')).toBeVisible()
    await expect(page.locator('.app-sidebar-settings-link')).toHaveCSS('width', '44px')
    await page.getByRole('button', { name: 'Expandir barra lateral' }).click()
    await expect(page.getByRole('button', { name: 'Contraer barra lateral' })).toBeVisible()
  })

  test('POS keeps keyboard-accessible shadcn flows on mobile and desktop', async ({ page }, testInfo) => {
    await createConnection(page)
    await page.goto('/items')
    await refreshCatalog(page)
    await page.goto('/pos')
    await expect(page.getByRole('heading', { name: 'POS' })).toBeVisible()
    await page.getByRole('button', { name: 'Abrir turno' }).click()
    if (testInfo.project.name === 'mobile') {
      await expect(page.getByRole('tab', { name: 'Productos' })).toHaveAttribute('aria-selected', 'true')
      await expect(page.getByRole('tab', { name: /Carrito/ })).toHaveAttribute('aria-selected', 'false')
      await page.getByRole('tab', { name: /Carrito/ }).click()
      await expect(page.getByRole('tab', { name: /Carrito/ })).toHaveAttribute('aria-selected', 'true')
      await page.getByRole('button', { name: 'Más acciones' }).click()
      await expect(page.getByRole('menuitem', { name: 'Mostrar productos' })).toBeVisible()
      await page.getByRole('menuitem', { name: 'Mostrar contexto' }).click()
    }
    await page.getByRole('combobox', { name: 'Buscar cliente' }).fill('Cliente')
    await expect(page.getByRole('option', { name: 'Cliente Demo' })).toBeVisible()
    await page.keyboard.press('Escape')
    const dimensions = await page.evaluate(() => ({ body: document.body.scrollWidth, viewport: window.innerWidth }))
    expect(dimensions.body).toBeLessThanOrEqual(dimensions.viewport + 1)
    if (testInfo.project.name === 'desktop') await expect(page.locator('.pos-layout')).toBeVisible()
  })

  test('POS prepares and submits an ERPNext closing entry after explicit confirmation', async ({ page }, testInfo) => {
    await createConnection(page)
    await page.goto('/items')
    await refreshCatalog(page)
    await page.goto('/pos')
    await page.getByRole('button', { name: 'Abrir turno' }).click()
    if (testInfo.project.name === 'mobile') {
      await page.getByRole('button', { name: 'Más acciones' }).click()
      await page.getByRole('menuitem', { name: 'Mostrar contexto' }).click()
    }
    await expect(page.getByText(/Turno abierto:/)).toBeVisible()
    await page.getByRole('button', { name: 'Preparar cierre' }).click()
    await expect(page.getByRole('heading', { name: 'Arqueo de cierre' })).toBeVisible()
    await expect(page.getByText('Resumen del servidor')).toBeVisible()
    await expect(page.locator('.pos-closing-summary-row').first()).toContainText('150.00')
    await page.getByRole('button', { name: 'Cerrar turno' }).click()
    await expect(page.getByRole('alertdialog')).toBeVisible()
    await page.getByRole('button', { name: 'Confirmar cierre' }).click()
    await expect(page.getByText('Turno cerrado: PCE-001')).toBeVisible()
  })

  test('opens a POS shift from the dedicated turn management view', async ({ page }) => {
    await createConnection(page)
    await page.goto('/pos/turnos')
    await expect(page.getByRole('heading', { name: 'Turnos' })).toBeVisible()
    await expect(page.getByText('Administrator', { exact: true })).toBeVisible()
    await expect(page.getByText('Disponible', { exact: true })).toBeVisible()
    await page.getByRole('button', { name: 'Abrir turno' }).click()
    await expect(page.getByRole('heading', { name: 'Abrir Caja Demo' })).toBeVisible()
    await page.getByLabel('Fondo inicial Efectivo').fill('500')
    await page.getByRole('button', { name: 'Confirmar apertura' }).click()
    await expect(page.getByRole('status').filter({ hasText: 'Turno abierto' })).toContainText('Turno abierto: SUP-001')
  })
})
