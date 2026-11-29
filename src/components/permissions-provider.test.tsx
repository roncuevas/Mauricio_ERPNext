import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ErpNextClient } from '../lib/erpnext'
import { loadPermissions, permissionActions, permissionDocTypes } from '../lib/permissions'
import { refreshPermissionCaches } from '../lib/permission-cache-refresh'
import { PermissionsProvider, usePermissions } from './permissions-provider'

vi.mock('../lib/permissions', async (importOriginal) => ({ ...await importOriginal<typeof import('../lib/permissions')>(), loadPermissions: vi.fn() }))
vi.mock('../lib/permission-cache-refresh', () => ({ refreshPermissionCaches: vi.fn() }))

beforeAll(() => { (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true })
beforeEach(() => { vi.mocked(refreshPermissionCaches).mockResolvedValue([]) })
afterEach(() => { vi.resetAllMocks(); localStorage.clear(); document.body.innerHTML = '' })

function Consumer() {
  const { snapshot, loading, error, refresh, can } = usePermissions()
  return <><output>{loading ? 'loading' : error ?? snapshot?.user ?? 'none'}</output><span>{String(can('Item', 'read'))}</span><button onClick={() => void refresh()}>refresh</button></>
}

describe('PermissionsProvider', () => {
  it('reuses the saved permissions after remount and checks again only on refresh', async () => {
    const grants = Object.fromEntries(permissionDocTypes.map((doctype) => [doctype, Object.fromEntries(permissionActions.map((action) => [action, doctype === 'Item' && action === 'read']))]))
    vi.mocked(loadPermissions).mockResolvedValue({ user: 'worker', checkedAt: new Date().toISOString(), grants })
    const client = { profileId: 'persisted-profile' } as ErpNextClient
    const target = document.createElement('div')
    document.body.append(target)
    const wrap = () => <QueryClientProvider client={new QueryClient()}><PermissionsProvider client={client}><Consumer /></PermissionsProvider></QueryClientProvider>
    let root = createRoot(target)
    await act(async () => { root.render(wrap()) })
    await vi.waitFor(() => expect(target.querySelector('output')?.textContent).toBe('worker'))
    expect(loadPermissions).toHaveBeenCalledTimes(1)
    await act(async () => root.unmount())
    root = createRoot(target)
    await act(async () => { root.render(wrap()) })
    expect(target.querySelector('output')?.textContent).toBe('worker')
    expect(loadPermissions).toHaveBeenCalledTimes(1)
    await act(async () => { target.querySelector('button')!.click() })
    await vi.waitFor(() => expect(loadPermissions).toHaveBeenCalledTimes(2))
    await act(async () => root.unmount())
  })

  it('does not keep permission verification loading while caches refresh', async () => {
    vi.mocked(loadPermissions).mockResolvedValue({ user: 'worker', checkedAt: new Date().toISOString(), grants: {} })
    vi.mocked(refreshPermissionCaches).mockReturnValue(new Promise(() => {}))
    const client = { profileId: 'slow-cache' } as ErpNextClient
    const target = document.createElement('div')
    document.body.append(target)
    const root = createRoot(target)
    await act(async () => { root.render(<QueryClientProvider client={new QueryClient()}><PermissionsProvider client={client}><Consumer /></PermissionsProvider></QueryClientProvider>) })
    await vi.waitFor(() => expect(target.querySelector('output')?.textContent).toBe('worker'))
    expect(target.querySelector('button')?.disabled).toBe(false)
    await act(async () => root.unmount())
  })
  it('fails closed on refresh errors and discards earlier grants', async () => {
    vi.mocked(loadPermissions).mockResolvedValueOnce({ user: 'first', checkedAt: '', grants: { Item: { read: true } } }).mockRejectedValueOnce(new Error('network'))
    const client = { profileId: 'store' } as ErpNextClient
    const target = document.createElement('div')
    document.body.append(target)
    const root = createRoot(target)
    await act(async () => { root.render(<QueryClientProvider client={new QueryClient()}><PermissionsProvider client={client}><Consumer /></PermissionsProvider></QueryClientProvider>) })
    await vi.waitFor(() => expect(target.querySelector('output')?.textContent).toBe('first'))
    expect(target.querySelector('span')?.textContent).toBe('true')
    await act(async () => { target.querySelector('button')!.click() })
    await vi.waitFor(() => expect(target.querySelector('output')?.textContent).toBe('network'))
    expect(target.querySelector('span')?.textContent).toBe('false')
    await act(async () => { root.unmount() })
  })
})
