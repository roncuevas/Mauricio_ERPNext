import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useListPage } from '../components/use-list-page'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { MetadataDocEditor } from '../components/metadata-editor'
import { usePermissions } from '../components/permissions-provider'
import { Button, Notice, PageHeader, RefreshButton, SearchButton, SearchInput, Spinner } from '../components/ui'
import { EmptyState, LoadingState } from '../components/ui/states'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../components/ui/table'
import { ErpNextDocumentLink } from '../components/erpnext-document-link'
import { createErpNextClient } from '../lib/erpnext'
import { listAllDocuments } from '../lib/pagination'
import { readSupplierCatalog, writeSupplierCatalog } from '../lib/supplier-cache'
import type { Supplier, SupplierCatalogCache } from '../lib/types'
import { queryKeys } from '../lib/query-keys'

type Client = ReturnType<typeof createErpNextClient>

export function SuppliersPage({ client, profileId }: { client: Client; profileId: string }) {
  const { can } = usePermissions()
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const query = useQuery({ queryKey: queryKeys.catalog.supplier(profileId), queryFn: () => readSupplierCatalog(profileId), staleTime: Infinity })
  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const [showAll, setShowAll] = useState(false)
  const [creating, setCreating] = useState(false)
  const [syncMessage, setSyncMessage] = useState('')
  const meta = useQuery({ queryKey: queryKeys.metadata.doctype(profileId, 'Supplier'), queryFn: () => client.getDocTypeMeta('Supplier'), enabled: creating })
  const refresh = useMutation({ mutationFn: async () => { const suppliers = await listAllDocuments<Supplier>(client, 'Supplier', { fields: ['name', 'supplier_name', 'supplier_group', 'supplier_type', 'country', 'disabled'], orderBy: 'supplier_name asc' }, (count) => setSyncMessage(`Descargando proveedores: ${count}`)); const next: SupplierCatalogCache = { profileId, updatedAt: new Date().toISOString(), suppliers }; return writeSupplierCatalog(next) }, onSuccess: (next) => { queryClient.setQueryData(queryKeys.catalog.supplier(profileId), next); setSyncMessage(`Proveedores actualizados: ${next.suppliers.length}`) }, onError: (error) => setSyncMessage(error.message) })
  const suppliers = (query.data?.suppliers ?? []).filter((supplier) => (showAll || !supplier.disabled) && (!search || [supplier.name, supplier.supplier_name, supplier.supplier_group, supplier.supplier_type, supplier.country].some((value) => String(value ?? '').toLocaleLowerCase().includes(search.toLocaleLowerCase()))))
  const supplierPage = useListPage(suppliers, `${search}|${showAll}`)
  async function onSaved(saved: Record<string, unknown>) { const created = { name: String(saved.name ?? ''), supplier_name: String(saved.supplier_name ?? saved.name ?? ''), supplier_group: String(saved.supplier_group ?? ''), supplier_type: String(saved.supplier_type ?? ''), country: String(saved.country ?? ''), disabled: Boolean(saved.disabled) }; const current = await readSupplierCatalog(profileId); if (current && created.name) { const next = { ...current, suppliers: [...current.suppliers.filter((supplier) => supplier.name !== created.name), created] }; await writeSupplierCatalog(next); queryClient.setQueryData(queryKeys.catalog.supplier(profileId), next) } else await queryClient.invalidateQueries({ queryKey: queryKeys.catalog.supplier(profileId) }); setCreating(false); setSyncMessage(`Proveedor creado: ${created.supplier_name}`) }
  return <section>
    <PageHeader
      title="Proveedores"
      description="Consulta proveedores y crea nuevos registros en ERPNext."
      action={<div className="flex flex-wrap gap-2">{can('Supplier', 'create') && <Button type="button" onClick={() => setCreating((current) => !current)}>{creating ? 'Cerrar formulario' : 'Nuevo proveedor'}</Button>}<RefreshButton label="Refrescar proveedores" onClick={() => refresh.mutate()} loading={refresh.isPending} /></div>}
      toolbar={<form onSubmit={(event) => { event.preventDefault(); setSearch(searchInput.trim()) }}><SearchInput value={searchInput} onChange={(event) => setSearchInput(event.target.value)} onClear={() => { setSearchInput(''); setSearch('') }} clearable={Boolean(search)} placeholder="Buscar proveedor, grupo, tipo o país..." aria-label="Buscar proveedores" /><SearchButton label="Buscar proveedores" /></form>}
      status={<><span>{query.data ? `${query.data.suppliers.length} proveedores en caché` : 'Proveedores sin descargar'}</span>{syncMessage && <span className="font-medium text-blue-700">{syncMessage}</span>}</>}
    />
    {creating && <div className="mb-5">{meta.isError && <Notice>{meta.error.message}</Notice>}{meta.isPending ? <Spinner /> : <MetadataDocEditor client={client} profileId={profileId} doctype="Supplier" name={null} fields={meta.data?.fields ?? []} initialValues={{ supplier_type: 'Company' }} onClose={() => setCreating(false)} onSaved={onSaved} />}</div>}
    <label className="flex items-center gap-2 mb-3"><input type="checkbox" checked={showAll} onChange={(event) => setShowAll(event.target.checked)} /> {t('productsPage.filters.allStatuses')}</label>
    <div ref={supplierPage.topRef} className="card overflow-hidden">
      {query.isError && <div className="p-4"><Notice>{query.error.message}</Notice></div>}
      {refresh.isError && <div className="p-4"><Notice>{refresh.error.message}</Notice></div>}
      {query.isPending ? <LoadingState /> : !query.data ? <EmptyState title="Aún no hay proveedores en la caché local." description="Pulsa “Refrescar proveedores” para descargarlos desde ERPNext." /> : suppliers.length === 0 ? <EmptyState title="No hay coincidencias." /> : <div className="overflow-x-auto"><Table className="min-w-[720px] text-left"><TableHeader><TableRow><TableHead>Proveedor</TableHead><TableHead>Grupo</TableHead><TableHead>Tipo</TableHead><TableHead>País</TableHead><TableHead>Estado</TableHead></TableRow></TableHeader><TableBody>{supplierPage.rows.map((supplier) => <TableRow key={supplier.name}><TableCell className="font-medium supplier-name-cell"><span className="supplier-name"><span>{supplier.supplier_name || supplier.name}</span><ErpNextDocumentLink client={client} doctype="Supplier" name={supplier.name} /></span></TableCell><TableCell>{supplier.supplier_group || '—'}</TableCell><TableCell>{supplier.supplier_type || '—'}</TableCell><TableCell>{supplier.country || '—'}</TableCell><TableCell>{supplier.disabled ? 'Deshabilitado' : 'Activo'}</TableCell></TableRow>)}</TableBody></Table></div>}
    </div>
    {supplierPage.pagination}
  </section>
}
