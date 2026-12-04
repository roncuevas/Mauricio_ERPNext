import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { usePermissions } from '../components/permissions-provider'
import { MetadataDocEditor } from '../components/metadata-editor'
import { useListPage } from '../components/use-list-page'
import { Button, Notice, PageHeader, RefreshButton, SearchButton, SearchInput, Spinner } from '../components/ui'
import { EmptyState, ErrorState, LoadingState } from '../components/ui/states'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../components/ui/table'
import { ErpNextDocumentLink } from '../components/erpnext-document-link'
import { createErpNextClient } from '../lib/erpnext'
import { listAllDocuments } from '../lib/pagination'
import { brandListFields, readBrandCatalog, writeBrandCatalog } from '../lib/brand-cache'
import { getCacheStatus } from '../lib/cache-policy'
import { queryKeys } from '../lib/query-keys'
import type { Brand, BrandCatalogCache } from '../lib/types'

type Client = ReturnType<typeof createErpNextClient>

export function BrandsPage({ client, profileId }: { client: Client; profileId: string }) {
  const { t, i18n } = useTranslation()
  const { can } = usePermissions()
  const queryClient = useQueryClient()
  const query = useQuery({ queryKey: queryKeys.catalog.brand(profileId), queryFn: () => readBrandCatalog(profileId), staleTime: Infinity })
  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const [showAll, setShowAll] = useState(false)
  const [editing, setEditing] = useState<string | null | undefined>(undefined)
  const [syncMessage, setSyncMessage] = useState('')
  const updatedAt = query.data?.updatedAt ? new Intl.DateTimeFormat(i18n.language, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(query.data.updatedAt)) : undefined
  const cacheStatus = query.data ? getCacheStatus('brands', query.data) : 'missing'
  const meta = useQuery({ queryKey: queryKeys.metadata.doctype(profileId, 'Brand'), queryFn: () => client.getDocTypeMeta('Brand'), enabled: editing !== undefined })
  const refresh = useMutation({ mutationFn: async () => {
    const fields = brandListFields((await client.getDocTypeMeta('Brand')).fields)
    const brands = await listAllDocuments<Brand>(client, 'Brand', { fields, orderBy: 'name asc' }, (count) => setSyncMessage(t('brandsPage.downloading', { count })))
    const next: BrandCatalogCache = { profileId, updatedAt: new Date().toISOString(), brands, hasDisabledField: fields.includes('disabled') }
    return writeBrandCatalog(next)
  }, onSuccess: (next) => { queryClient.setQueryData(queryKeys.catalog.brand(profileId), next); setSyncMessage(t('brandsPage.refreshed', { count: next.brands.length })) }, onError: () => setSyncMessage('') })
  const brands = (query.data?.brands ?? []).filter((brand) => (showAll || !brand.disabled) && (!search || brand.name.toLocaleLowerCase().includes(search.toLocaleLowerCase())))
  const page = useListPage(brands, `${search}|${showAll}`)

  async function onSaved(saved: Record<string, unknown>) {
    const brand: Brand = { name: String(saved.name ?? ''), disabled: Boolean(saved.disabled) }
    const current = await readBrandCatalog(profileId)
    if (current && brand.name) {
      const next = { ...current, hasDisabledField: meta.data?.fields.some((field) => field.fieldname === 'disabled') ?? current.hasDisabledField, brands: [...current.brands.filter((row) => row.name !== brand.name), brand].sort((a, b) => a.name.localeCompare(b.name)) }
      await writeBrandCatalog(next)
      queryClient.setQueryData(queryKeys.catalog.brand(profileId), next)
    } else {
      try {
        const fields = brandListFields(meta.data?.fields ?? [])
        const brands = await listAllDocuments<Brand>(client, 'Brand', { fields, orderBy: 'name asc' })
        const next: BrandCatalogCache = { profileId, updatedAt: new Date().toISOString(), brands, hasDisabledField: fields.includes('disabled') }
        await writeBrandCatalog(next)
        queryClient.setQueryData(queryKeys.catalog.brand(profileId), next)
        setSyncMessage(t('brandsPage.saved', { name: brand.name }))
      } catch {
        await queryClient.invalidateQueries({ queryKey: queryKeys.catalog.brand(profileId) })
        setSyncMessage(t('brandsPage.savedNeedsRefresh', { name: brand.name }))
      }
    }
    setEditing(undefined)
    if (current) setSyncMessage(t('brandsPage.saved', { name: brand.name }))
  }

  return <section>
    <PageHeader title={t('brandsPage.title')} description={t('brandsPage.description')}
      action={<div className="flex flex-wrap gap-2">{can('Brand', 'create') && <Button type="button" onClick={() => setEditing(null)}>{t('brandsPage.new')}</Button>}<RefreshButton label={t('brandsPage.refresh')} onClick={() => refresh.mutate()} loading={refresh.isPending} /></div>}
      toolbar={<form onSubmit={(event) => { event.preventDefault(); setSearch(searchInput.trim()) }}><SearchInput value={searchInput} onChange={(event) => setSearchInput(event.target.value)} onClear={() => { setSearchInput(''); setSearch('') }} clearable={Boolean(search)} placeholder={t('brandsPage.searchPlaceholder')} aria-label={t('brandsPage.searchLabel')} /><SearchButton label={t('brandsPage.searchLabel')} /></form>}
      status={<><span>{query.data ? t('brandsPage.cachedCount', { count: query.data.brands.length }) : t('brandsPage.notDownloaded')}</span>{updatedAt && <span>{t('brandsPage.lastUpdated', { date: updatedAt })} · {t(`brandsPage.cacheStatus.${cacheStatus}`)}</span>}{syncMessage && <span className="font-medium text-blue-700">{syncMessage}</span>}</>} />
    {editing !== undefined && <div className="mb-5">{meta.isError && <Notice>{meta.error.message}</Notice>}{meta.isPending ? <Spinner /> : <MetadataDocEditor client={client} profileId={profileId} doctype="Brand" name={editing} fields={meta.data?.fields ?? []} onClose={() => setEditing(undefined)} onSaved={onSaved} />}</div>}
    {refresh.isError && <div className="mb-4"><ErrorState message={query.data && updatedAt ? t('brandsPage.refreshFailedWithCache', { date: updatedAt }) : t('brandsPage.refreshFailedNoCache')} onRetry={() => refresh.mutate()} /></div>}
    {query.data?.hasDisabledField && <label className="mb-3 flex items-center gap-2"><input type="checkbox" checked={showAll} onChange={(event) => setShowAll(event.target.checked)} /> {t('brandsPage.showDisabled')}</label>}
    <div ref={page.topRef} className="card overflow-hidden">
      {query.isError && <div className="p-4"><Notice>{query.error.message}</Notice></div>}
      {query.isPending ? <LoadingState /> : !query.data ? <EmptyState title={t('brandsPage.emptyNotDownloadedTitle')} description={t('brandsPage.emptyNotDownloadedDescription')} action={<Button type="button" onClick={() => refresh.mutate()} disabled={refresh.isPending}>{t('brandsPage.refresh')}</Button>} /> : query.data.brands.length === 0 ? <EmptyState title={t('brandsPage.emptyCatalogTitle')} description={t('brandsPage.emptyCatalogDescription')} /> : brands.length === 0 && search ? <EmptyState title={t('brandsPage.noSearchResults')} action={<Button type="button" variant="secondary" onClick={() => { setSearch(''); setSearchInput('') }}>{t('brandsPage.clearSearch')}</Button>} /> : brands.length === 0 ? <EmptyState title={t('brandsPage.noActiveBrands')} description={t('brandsPage.noActiveBrandsDescription')} action={query.data.hasDisabledField ? <Button type="button" variant="secondary" onClick={() => setShowAll(true)}>{t('brandsPage.showDisabled')}</Button> : undefined} /> : <div className="overflow-x-auto"><Table className="min-w-[480px] text-left"><TableHeader><TableRow><TableHead>{t('brandsPage.brand')}</TableHead><TableHead>{t('brandsPage.status')}</TableHead><TableHead>{t('common.actions')}</TableHead></TableRow></TableHeader><TableBody>{page.rows.map((brand) => <TableRow key={brand.name}><TableCell className="font-medium"><span className="supplier-name"><span>{brand.name}</span><ErpNextDocumentLink client={client} doctype="Brand" name={brand.name} /></span></TableCell><TableCell>{brand.disabled ? t('brandsPage.disabled') : t('brandsPage.active')}</TableCell><TableCell>{can('Brand', 'write') && <Button type="button" size="compact" variant="secondary" onClick={() => setEditing(brand.name)}>{t('common.edit')}</Button>}</TableCell></TableRow>)}</TableBody></Table></div>}
    </div>
    {page.pagination}
  </section>
}
