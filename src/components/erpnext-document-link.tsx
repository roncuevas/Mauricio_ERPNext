import { ExternalLink } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { buttonVariants } from './ui/button'
import type { ErpNextClient } from '../lib/erpnext'

/** Opens an existing ERPNext document without changing the current workspace. */
export function ErpNextDocumentLink({ client, doctype, name, single = false }: { client: Pick<ErpNextClient, 'documentUrl'>; doctype: string; name?: string | null; single?: boolean }) {
  const { t } = useTranslation()
  if (!name || !doctype) return null
  const label = `${t('stockPage.openInErpNext')}: ${name}`
  return <a className={buttonVariants({ variant: 'secondary', size: 'icon', className: 'button-icon-compact' })} href={client.documentUrl(doctype, name, single)} target="_blank" rel="noopener noreferrer" aria-label={label} title={label} onClick={(event) => event.stopPropagation()}><ExternalLink aria-hidden="true" /></a>
}
