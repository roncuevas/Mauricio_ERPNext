import { describe, expect, it, vi } from 'vitest'
import type { ErpNextClient } from './erpnext'
import { canVisitRoute, hasPermission, loadPermissions, permissionActions, permissionDocTypes, routeDocument } from './permissions'

describe('permission snapshots', () => {
  it('uses server decisions for the current user and every required capability', async () => {
    const hasPermissionFromServer = vi.fn(async (doctype: string, action: string) => doctype === 'Item' && action === 'read')
    const client = { getCurrentUser: async () => 'worker@example.com', hasPermission: hasPermissionFromServer } as unknown as ErpNextClient
    const snapshot = await loadPermissions(client)
    expect(snapshot.user).toBe('worker@example.com')
    expect(hasPermissionFromServer).toHaveBeenCalledTimes(permissionDocTypes.length * permissionActions.length)
    expect(hasPermission(snapshot, 'Item', 'read')).toBe(true)
    expect(hasPermission(snapshot, 'Item', 'write')).toBe(false)
    expect(hasPermission(snapshot, 'Unknown', 'read')).toBe(false)
  })

  it('fails the entire refresh on network or malformed-response errors', async () => {
    const client = { getCurrentUser: async () => 'worker@example.com', hasPermission: async () => { throw new Error('network') } } as unknown as ErpNextClient
    await expect(loadPermissions(client)).rejects.toThrow('network')
    expect(hasPermission(null, 'Item', 'read')).toBe(false)
  })

  it('does not accept Guest as an authenticated user', async () => {
    const client = { getCurrentUser: async () => 'Guest' } as unknown as ErpNextClient
    await expect(loadPermissions(client)).rejects.toThrow()
  })

  it('distinguishes reading from creating and rejects unknown routes', () => {
    const snapshot = { user: 'worker', checkedAt: '', grants: { Item: { read: true, create: false } } }
    expect(canVisitRoute(snapshot, '/items')).toBe(true)
    expect(canVisitRoute(snapshot, '/items/new')).toBe(false)
    expect(canVisitRoute(snapshot, '/items/ITEM-1')).toBe(true)
    expect(canVisitRoute(snapshot, '/unknown')).toBe(false)
    expect(canVisitRoute(null, '/settings')).toBe(true)
  })

  it('only identifies explicit document routes for shared access', () => {
    expect(routeDocument('/items/ITEM%2F1/uoms')).toEqual({ doctype: 'Item', name: 'ITEM/1' })
    expect(routeDocument('/pos/ventas/SO-1/editar')).toEqual({ doctype: 'Sales Order', name: 'SO-1' })
    expect(routeDocument('/pos/cotizaciones/Q-1/editar')).toEqual({ doctype: 'Quotation', name: 'Q-1' })
    for (const path of ['/items', '/items/new', '/variants/new', '/pos/ventas/nueva', '/items/%ZZ', '/items/X/other']) expect(routeDocument(path)).toBeNull()
  })
})
