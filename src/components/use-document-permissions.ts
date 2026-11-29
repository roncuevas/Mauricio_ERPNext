import { useQuery } from '@tanstack/react-query'
import type { ErpNextClient } from '../lib/erpnext'
import type { PermissionAction } from '../lib/permissions'
import { usePermissions } from './permissions-provider'

/** Existing documents can have owner, sharing and user restrictions beyond the DocType grant. */
export function useDocumentPermissions(client: ErpNextClient, doctype: string, name?: string, actions: readonly PermissionAction[] = ['read', 'write', 'submit', 'cancel', 'amend']) {
  const { snapshot, can } = usePermissions()
  const query = useQuery({
    queryKey: ['document-permissions', client.profileId, snapshot?.checkedAt, doctype, name, actions.join(',')],
    queryFn: async () => {
      const results = await Promise.all(actions.map((action) => client.hasPermission(doctype, action, name!)))
      return Object.fromEntries(actions.map((action, index) => [action, results[index]]))
    },
    enabled: Boolean(snapshot && name),
    retry: false,
    staleTime: 0,
  })
  return {
    loading: Boolean(name && snapshot && query.isPending),
    error: query.error,
    retry: () => query.refetch(),
    can: (action: PermissionAction) => {
      if (!snapshot) return false
      if (!name) return can(doctype, action)
      if (query.isError) return false
      const value = query.data?.[action]
      return value === true
    },
  }
}
