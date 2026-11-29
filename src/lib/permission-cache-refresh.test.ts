import 'fake-indexeddb/auto'
import { describe, expect, it, vi } from 'vitest'
import type { ErpNextClient } from './erpnext'
import { newPermissionCacheScope } from './cache-scope'
import { refreshPermissionCaches } from './permission-cache-refresh'
import { readSupplierCatalog, writeSupplierCatalog } from './supplier-cache'
import type { PermissionSnapshot } from './permissions'

const permissions: PermissionSnapshot = { user: 'worker', checkedAt: 'now', grants: { Supplier: { read: true } } }

describe('permission cache revalidation', () => {
  it('rebuilds an existing cache with records returned for the current user', async () => {
    const old = newPermissionCacheScope('revalidate-a')
    const next = newPermissionCacheScope('revalidate-a')
    await writeSupplierCatalog({ profileId: old, updatedAt: '2026-01-01', suppliers: [{ name: 'old', supplier_name: 'Restricted' }] })
    const client = { profileId: 'revalidate-a', listDocuments: vi.fn().mockResolvedValue({ data: [{ name: 'allowed', supplier_name: 'Allowed' }] }) } as unknown as ErpNextClient
    expect(await refreshPermissionCaches(client, permissions, old, next)).toEqual([])
    expect((await readSupplierCatalog(next))?.suppliers.map((supplier) => supplier.name)).toEqual(['allowed'])
    expect((await readSupplierCatalog(old))?.suppliers[0].name).toBe('old')
  })

  it('does not copy stale data when revalidation fails or access is denied', async () => {
    const old = newPermissionCacheScope('revalidate-b')
    const next = newPermissionCacheScope('revalidate-b')
    await writeSupplierCatalog({ profileId: old, updatedAt: '2026-01-01', suppliers: [{ name: 'old' }] })
    const client = { profileId: 'revalidate-b', listDocuments: vi.fn().mockRejectedValue(new Error('offline')) } as unknown as ErpNextClient
    expect(await refreshPermissionCaches(client, permissions, old, next)).toEqual(['suppliers'])
    expect(await readSupplierCatalog(next)).toBeNull()
    expect(await refreshPermissionCaches(client, { ...permissions, grants: {} }, old, newPermissionCacheScope('revalidate-b'))).toEqual([])
  })
})
