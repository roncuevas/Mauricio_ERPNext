import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { ErpNextClient } from '../lib/erpnext'
import { clearStoredPermissions, hasPermission, loadPermissions, readStoredPermissions, storePermissions, type PermissionAction, type PermissionSnapshot } from '../lib/permissions'
import { useQueryClient } from '@tanstack/react-query'
import { belongsToProfile, newPermissionCacheScope, permissionRevisionKey, readLastPermissionCacheScope, rememberPermissionCacheScope } from '../lib/cache-scope'
import { refreshPermissionCaches } from '../lib/permission-cache-refresh'
import type { ManagedCacheId } from '../lib/cache-manager'
import { clearPermissionCacheScope } from '../lib/profile-data'
import i18n from '../lib/i18n'

type PermissionContextValue = {
  snapshot: PermissionSnapshot | null
  loading: boolean
  error: string | null
  cacheScope: string | null
  cacheFailures: ManagedCacheId[]
  refresh: () => Promise<void>
  can: (doctype: string, action: PermissionAction) => boolean
}

const PermissionContext = createContext<PermissionContextValue | null>(null)

export function PermissionsProvider({ client, children }: { client: ErpNextClient; children: ReactNode }) {
  const queryClient = useQueryClient()
  const [result, setResult] = useState<{ client: ErpNextClient; snapshot: PermissionSnapshot; cacheScope: string; cacheFailures: ManagedCacheId[] } | null>(null)
  const snapshot = result?.client === client ? result.snapshot : null
  const cacheScope = result?.client === client ? result.cacheScope : null
  const cacheFailures = result?.client === client ? result.cacheFailures : []
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const generation = useRef(0)
  const previousScope = useRef<{ client: ErpNextClient; scope: string } | null>(null)

  const refresh = useCallback(async (broadcast = true) => {
    const current = ++generation.current
    setResult(null)
    setLoading(true)
    setError(null)
    try { clearStoredPermissions(client.profileId) } catch { /* Continue with the in-memory state if storage is unavailable. */ }
    if (broadcast) {
      try { localStorage.setItem(permissionRevisionKey(client.profileId), crypto.randomUUID()) } catch { /* Other tabs retain their own verified state. */ }
    }
    try {
      // Prevent in-memory results fetched under an earlier permission set from
      // being reused once the newly verified session is displayed.
      const belongs = (query: { queryKey: readonly unknown[] }) => query.queryKey.some((key) => typeof key === 'string' && belongsToProfile(key, client.profileId))
      await queryClient.cancelQueries({ predicate: belongs })
      queryClient.removeQueries({ predicate: belongs })
      let timeout: number | undefined
      const next = await Promise.race([
        loadPermissions(client),
        new Promise<never>((_, reject) => { timeout = window.setTimeout(() => reject(new Error(i18n.t('errors.timeout'))), 30_000) }),
      ]).finally(() => window.clearTimeout(timeout))
      const nextScope = newPermissionCacheScope(client.profileId)
      const sourceScope = previousScope.current?.client === client ? previousScope.current.scope : readLastPermissionCacheScope(client.profileId)
      if (current === generation.current) {
        const oldScope = previousScope.current?.client === client ? previousScope.current.scope : null
        previousScope.current = { client, scope: nextScope }
        try { rememberPermissionCacheScope(client.profileId, nextScope) } catch { /* The current session can still use its isolated cache. */ }
        try { storePermissions(client.profileId, next, nextScope) } catch { /* Retry storage on a later refresh. */ }
        setResult({ client, snapshot: next, cacheScope: nextScope, cacheFailures: [] })
        // Cache downloads may take much longer than permission checks. The new
        // scope is empty until revalidation finishes, so old records stay hidden.
        void refreshPermissionCaches(client, next, sourceScope, nextScope).then(async (failures) => {
          if (current !== generation.current) {
            if (readStoredPermissions(client.profileId)?.cacheScope !== nextScope) await clearPermissionCacheScope(client.profileId, nextScope)
            else await queryClient.invalidateQueries({ predicate: (query) => query.queryKey.includes(nextScope) })
            return
          }
          setResult({ client, snapshot: next, cacheScope: nextScope, cacheFailures: failures })
          await queryClient.invalidateQueries({ predicate: (query) => query.queryKey.includes(nextScope) })
          if (oldScope && oldScope !== nextScope) window.setTimeout(() => { void clearPermissionCacheScope(client.profileId, oldScope).catch(() => undefined) }, 120_000)
        }).catch(() => { if (current === generation.current) setError(i18n.t('settings.permissions.failed')) })
      }
    } catch (cause) {
      if (current === generation.current) setError(cause instanceof Error ? cause.message : 'No se pudieron actualizar los permisos.')
    } finally {
      if (current === generation.current) setLoading(false)
    }
  }, [client, queryClient])

  useEffect(() => {
    let active = true
    const stored = readStoredPermissions(client.profileId)
    if (stored) {
      previousScope.current = { client, scope: stored.cacheScope }
      setResult({ client, ...stored, cacheFailures: [] })
      setLoading(false)
      setError(null)
    } else queueMicrotask(() => { if (active) void refresh(false) })
    return () => { active = false; generation.current++ }
  }, [client, refresh])

  useEffect(() => {
    function onStorage(event: StorageEvent) {
      if (event.key === permissionRevisionKey(client.profileId) && event.newValue) void refresh(false)
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [client.profileId, refresh])

  const value = useMemo(() => ({ snapshot, loading, error, cacheScope, cacheFailures, refresh, can: (doctype: string, action: PermissionAction) => hasPermission(snapshot, doctype, action) }), [snapshot, loading, error, cacheScope, cacheFailures, refresh])
  return <PermissionContext.Provider value={value}>{children}</PermissionContext.Provider>
}

export function usePermissions() {
  const value = useContext(PermissionContext)
  if (!value) throw new Error('PermissionsProvider no está disponible.')
  return value
}
