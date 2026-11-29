// A fresh namespace keeps server-backed caches from a previous permission check
// out of the new session. User-owned drafts and preferences use the base id.
const separator = '::permission-cache::'

export function newPermissionCacheScope(profileId: string) {
  return `${profileId}${separator}${crypto.randomUUID()}`
}

export function baseProfileId(profileId: string) {
  const index = profileId.indexOf(separator)
  return index < 0 ? profileId : profileId.slice(0, index)
}

export function belongsToProfile(scope: string, profileId: string) {
  return scope === profileId || scope.startsWith(`${profileId}${separator}`)
}

function pointerKey(profileId: string) { return `mauricio-erpnext:permission-cache-scope:${profileId}` }
export function permissionRevisionKey(profileId: string) { return `mauricio-erpnext:permission-revision:${profileId}` }

export function readLastPermissionCacheScope(profileId: string) {
  try {
    const scope = localStorage.getItem(pointerKey(profileId))
    return scope && belongsToProfile(scope, profileId) ? scope : profileId
  } catch { return profileId }
}

export function rememberPermissionCacheScope(profileId: string, scope: string) {
  if (!belongsToProfile(scope, profileId)) throw new Error('La caché no corresponde al perfil activo.')
  localStorage.setItem(pointerKey(profileId), scope)
}
