import type { ErpNextClient } from './erpnext'
import { canRefreshCache, type PermissionSnapshot } from './permissions'
import { readManagedCacheOverviews, runManagedCacheRefresh, type ManagedCacheId } from './cache-manager'
import { readPosPreferences } from './pos-preferences'
import type { PosProfile } from './types'

/** Rebuild previously downloaded caches in a fresh namespace, without copying old records. */
export async function refreshPermissionCaches(client: ErpNextClient, snapshot: PermissionSnapshot, previousScope: string, nextScope: string) {
  const existing = await readManagedCacheOverviews(previousScope)
  let activeProfile: PosProfile | undefined
  const name = readPosPreferences(client.profileId).profileName
  if (name && canRefreshCache(snapshot, 'posContext')) {
    try { activeProfile = await client.getDocument<PosProfile>('POS Profile', name) } catch { /* Context-dependent caches stay unavailable. */ }
  }
  const ids = existing.filter((entry) => entry.updatedAt && canRefreshCache(snapshot, entry.id) && (!entry.requiresContext || activeProfile?.company)).map((entry) => entry.id)
  const context = { client, profileId: nextScope, activeProfile, date: new Date().toISOString().slice(0, 10) }
  const failures: ManagedCacheId[] = []
  let index = 0
  await Promise.all(Array.from({ length: 3 }, async () => {
    while (index < ids.length) {
      const id = ids[index++]
      try {
        const result = await runManagedCacheRefresh(id, context)
        if (result && typeof result === 'object' && 'issues' in result && Array.isArray(result.issues) && result.issues.length) failures.push(id)
      } catch { failures.push(id) }
    }
  }))
  return failures
}
