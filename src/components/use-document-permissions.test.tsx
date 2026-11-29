import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import type { ErpNextClient } from '../lib/erpnext'
import { loadPermissions } from '../lib/permissions'
import { PermissionsProvider } from './permissions-provider'
import { useDocumentPermissions } from './use-document-permissions'

vi.mock('../lib/permissions', async (importOriginal) => ({ ...await importOriginal<typeof import('../lib/permissions')>(), loadPermissions: vi.fn() }))
beforeAll(() => { (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true })
afterEach(() => { vi.resetAllMocks(); document.body.innerHTML = '' })

function DocumentActions({ client, name }: { client: ErpNextClient; name?: string }) {
  const permissions = useDocumentPermissions(client, 'Sales Order', name)
  return <><output>{String(permissions.can('write'))}:{String(permissions.can('submit'))}:{String(permissions.can('create'))}</output><button onClick={() => void permissions.retry()}>retry</button></>
}

describe('document permissions', () => {
  it('uses the individual document permissions instead of the broader DocType grant', async () => {
    vi.mocked(loadPermissions).mockResolvedValue({ user: 'worker', checkedAt: 'first', grants: { 'Sales Order': { write: true, submit: true, create: true } } })
    const check = vi.fn(async (_doctype: string, action: string) => action === 'submit')
    const client = { profileId: 'store', hasPermission: check } as unknown as ErpNextClient
    const target = document.createElement('div')
    document.body.append(target)
    const root = createRoot(target)
    await act(async () => { root.render(<QueryClientProvider client={new QueryClient()}><PermissionsProvider client={client}><DocumentActions client={client} name="SO-1" /></PermissionsProvider></QueryClientProvider>) })
    await vi.waitFor(() => expect(target.querySelector('output')?.textContent).toBe('false:true:false'))
    expect(check).toHaveBeenCalledWith('Sales Order', 'write', 'SO-1')
    expect(check).toHaveBeenCalledWith('Sales Order', 'submit', 'SO-1')
    await act(async () => { root.unmount() })
  })

  it('discards previously granted document actions after a failed recheck', async () => {
    vi.mocked(loadPermissions).mockResolvedValue({ user: 'worker', checkedAt: 'first', grants: { 'Sales Order': { write: true } } })
    let failing = false
    const client = { profileId: 'retry-store', hasPermission: vi.fn(async () => { if (failing) throw new Error('offline'); return true }) } as unknown as ErpNextClient
    const target = document.createElement('div')
    document.body.append(target)
    const root = createRoot(target)
    await act(async () => { root.render(<QueryClientProvider client={new QueryClient()}><PermissionsProvider client={client}><DocumentActions client={client} name="SO-1" /></PermissionsProvider></QueryClientProvider>) })
    await vi.waitFor(() => expect(target.querySelector('output')?.textContent).toBe('true:true:false'))
    failing = true
    await act(async () => { target.querySelector('button')!.click() })
    await vi.waitFor(() => expect(target.querySelector('output')?.textContent).toBe('false:false:false'))
    await act(async () => { root.unmount() })
  })
})
