import { afterEach, describe, expect, it, vi } from 'vitest'
import { createErpNextClient } from './erpnext'
import type { ConnectionProfile } from './types'

const client = createErpNextClient({ id: 'test', baseUrl: 'https://erp.example', apiKey: 'key', apiSecret: 'secret' } as ConnectionProfile)

afterEach(() => vi.unstubAllGlobals())

describe('ERPNext permissions', () => {
  it('checks a DocType permission using the current credentials', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ message: { has_permission: true } }), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    await expect(client.hasPermission('Item', 'create')).resolves.toBe(true)
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ doctype: 'Item', docname: '', perm_type: 'create' })
  })

  it('rejects malformed permission responses rather than granting access', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ message: { has_permission: 'true' } }), { status: 200 })))
    await expect(client.hasPermission('Item', 'read')).rejects.toThrow()
  })

  it('requests permissions for the specific document', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ message: { permissions: { read: 1, write: 0 } } }), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    await expect(client.getDocumentPermissions('Item', 'ITEM-1')).resolves.toEqual({ read: 1, write: 0 })
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ doctype: 'Item', docname: 'ITEM-1' })
  })
})
