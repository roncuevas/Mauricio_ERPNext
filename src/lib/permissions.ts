import type { ErpNextClient, ErpNextPermission } from './erpnext'
import type { ManagedCacheId } from './cache-manager'

// These are the top-level documents owned by the app's screens. Child-table
// access is evaluated by Frappe through the parent document.
export const permissionDocTypes = [
  'Item', 'Item Price', 'Price List', 'Bin', 'Warehouse', 'Company', 'Supplier', 'Brand', 'Customer',
  'Sales Invoice', 'POS Invoice', 'POS Profile', 'POS Opening Entry', 'POS Closing Entry',
  'Sales Order', 'Quotation', 'Purchase Receipt', 'Stock Reconciliation', 'DocType',
] as const

export const permissionActions = ['read', 'create', 'write', 'delete', 'submit', 'cancel', 'amend', 'print', 'email'] as const satisfies readonly ErpNextPermission[]
export type PermissionAction = typeof permissionActions[number]
export type PermissionSnapshot = {
  user: string
  checkedAt: string
  grants: Record<string, Partial<Record<PermissionAction, boolean>>>
}

const storedPermissionKey = (profileId: string) => `mauricio-erpnext:permissions:${profileId}`

export function readStoredPermissions(profileId: string): { snapshot: PermissionSnapshot; cacheScope: string } | null {
  try {
    const stored = JSON.parse(localStorage.getItem(storedPermissionKey(profileId)) ?? 'null')
    const snapshot = stored?.snapshot
    if (stored?.version !== 1 || typeof stored.cacheScope !== 'string' || !stored.cacheScope.startsWith(`${profileId}::permission-cache::`) || typeof snapshot?.user !== 'string' || !snapshot.user || typeof snapshot.checkedAt !== 'string' || !Number.isFinite(Date.parse(snapshot.checkedAt))) return null
    // New doctypes are denied until an explicit permission refresh, while previously verified snapshots remain reusable on login.
    const previouslySupportedDocTypes = permissionDocTypes.filter((doctype) => doctype !== 'Brand')
    if (!snapshot.grants || previouslySupportedDocTypes.some((doctype) => permissionActions.some((action) => typeof snapshot.grants[doctype]?.[action] !== 'boolean'))) return null
    return { snapshot, cacheScope: stored.cacheScope }
  } catch { return null }
}

export function storePermissions(profileId: string, snapshot: PermissionSnapshot, cacheScope: string) {
  localStorage.setItem(storedPermissionKey(profileId), JSON.stringify({ version: 1, snapshot, cacheScope }))
}

export function clearStoredPermissions(profileId: string) { localStorage.removeItem(storedPermissionKey(profileId)) }

/** Ask Frappe to evaluate permissions; do not infer them from role metadata. */
export async function loadPermissions(client: ErpNextClient): Promise<PermissionSnapshot> {
  const user = await client.getCurrentUser()
  if (typeof user !== 'string' || !user.trim() || user === 'Guest') throw new Error('No se pudo verificar el usuario de ERPNext.')
  const jobs = permissionDocTypes.flatMap((doctype) => permissionActions.map((action) => ({ doctype, action })))
  const grants: PermissionSnapshot['grants'] = {}
  let index = 0
  // Limit concurrent requests to avoid overwhelming smaller ERPNext installations.
  await Promise.all(Array.from({ length: 8 }, async () => {
    while (index < jobs.length) {
      const { doctype, action } = jobs[index++]
      const allowed = await client.hasPermission(doctype, action)
      ;(grants[doctype] ??= {})[action] = allowed
    }
  }))
  return { user, checkedAt: new Date().toISOString(), grants }
}

export function hasPermission(snapshot: PermissionSnapshot | null, doctype: string, action: PermissionAction) {
  return snapshot?.grants[doctype]?.[action] === true
}

type Requirement = readonly [doctype: string, action: PermissionAction]

/** The longest matching route wins, so edit and creation URLs need their own grant. */
export function routeRequirements(path: string): readonly Requirement[] {
  if (path === '/' || path === '/settings' || path.startsWith('/settings/')) return []
  if (path === '/items/new' || path === '/variants/new') return [['Item', 'create']]
  if (/^\/(items|variants)\/[^/]+/.test(path)) return [['Item', 'read']]
  if (path === '/items' || path === '/variants') return [['Item', 'read']]
  if (path === '/pendientes') return [['Item', 'read'], ['Item Price', 'read']]
  if (path === '/prices' || path.startsWith('/prices/')) return [['Item Price', 'read']]
  if (path === '/stock/receipt') return [['Purchase Receipt', 'create']]
  if (path === '/stock/reconciliation') return [['Stock Reconciliation', 'create']]
  if (path === '/stock' || path.startsWith('/stock/')) return [['Bin', 'read'], ['Warehouse', 'read']]
  if (path === '/suppliers') return [['Supplier', 'read']]
  if (path === '/brands') return [['Brand', 'read']]
  if (path === '/doctypes') return [['DocType', 'read']]
  if (path === '/pos/turnos') return [['POS Opening Entry', 'read'], ['POS Profile', 'read']]
  if (path === '/pos/ventas/nueva') return [['Sales Order', 'create']]
  if (path === '/pos/ventas' || path.startsWith('/pos/ventas/')) return [['Sales Order', 'read']]
  if (path === '/pos/cotizaciones/nueva') return [['Quotation', 'create']]
  if (path === '/pos/cotizaciones' || path.startsWith('/pos/cotizaciones/')) return [['Quotation', 'read']]
  if (path === '/pos') return [['POS Profile', 'read'], ['Item', 'read']]
  // An unmapped path must not silently acquire access.
  return [['', 'read']]
}

export function canVisitRoute(snapshot: PermissionSnapshot | null, path: string) {
  return routeRequirements(path).every(([doctype, action]) => hasPermission(snapshot, doctype, action))
}

/** Only detail routes may fall back to Frappe's permission for a shared document. */
export function routeDocument(path: string): { doctype: string; name: string } | null {
  const item = /^\/(?:items|variants)\/([^/]+)(?:\/uoms)?\/?$/.exec(path)
  const sales = /^\/pos\/ventas\/([^/]+)\/editar\/?$/.exec(path)
  const quotation = /^\/pos\/cotizaciones\/([^/]+)\/editar\/?$/.exec(path)
  const match = item ?? sales ?? quotation
  if (!match) return null
  try {
    const name = decodeURIComponent(match[1])
    if (!name || name === 'new' || name === 'nueva') return null
    return { doctype: item ? 'Item' : sales ? 'Sales Order' : 'Quotation', name }
  } catch { return null }
}

const cacheReadRequirements: Record<ManagedCacheId, readonly string[]> = {
  products: ['Item'], variants: ['Item'], uom: ['Item'], prices: ['Item Price'], priceLists: ['Price List'],
  stock: ['Bin', 'Warehouse', 'Company'], suppliers: ['Supplier'], brands: ['Brand'], customers: ['Customer'], doctypes: ['DocType'],
  salesOrders: ['Sales Order'], posContext: ['POS Profile'], shifts: ['POS Opening Entry', 'POS Profile'], quotations: ['Quotation'],
}

export function canRefreshCache(snapshot: PermissionSnapshot | null, id: ManagedCacheId) {
  return cacheReadRequirements[id].every((doctype) => hasPermission(snapshot, doctype, 'read'))
}
