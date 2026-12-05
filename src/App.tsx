import { lazy, Suspense, useEffect, useMemo, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Link, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from './components/ui/alert-dialog'
import { Button, IconButton, Spinner } from './components/ui'
import { DesktopNavigation, MobileNavigation, NavLink, SidebarIcon, ThemeModeToggle } from './components/layout'
import { ConnectionScreen } from './components/connection-screen'
import { WebAppInstallButton } from './components/web-app-install-button'
import { ConnectionStatus } from './components/connection-status'
import { GlobalSearch } from './components/global-search'
import { WorkspaceNavigation } from './components/workspace-navigation'
import { LanguageSelector } from './components/language-selector'
import { RouteErrorBoundary } from './components/route-error-boundary'
import { PermissionsProvider, usePermissions } from './components/permissions-provider'
import { useDocumentPermissions } from './components/use-document-permissions'
import { canRefreshCache, canVisitRoute, routeDocument, type PermissionSnapshot } from './lib/permissions'
import { createErpNextClient } from './lib/erpnext'
import { clearLocalSession, localSessionStorageKey, restoreLocalSession, startLocalSession } from './lib/session'
import { readProfiles } from './lib/storage'
import { readSharedConnection } from './lib/share-link'
import { readItemCatalog } from './lib/item-cache'
import { readItemPriceCatalog } from './lib/price-cache'
import { readVariantCatalogOrItems } from './lib/variant-cache'
import { queryKeys } from './lib/query-keys'
import { markPerformance } from './lib/performance'
import { readAppPreferences, writeAppPreferences, type AppPreferences } from './lib/app-preferences'
import { readPosPreferences } from './lib/pos-preferences'
import { runManagedCacheRefresh, type ManagedCacheId } from './lib/cache-manager'
import type { ConnectionProfile, PosProfile } from './lib/types'
import { useTranslation } from 'react-i18next'

const ItemEditorPage = lazy(() => import('./pages/editors').then(({ ItemEditorPage }) => ({ default: ItemEditorPage })))
const UomEditorPage = lazy(() => import('./pages/editors').then(({ UomEditorPage }) => ({ default: UomEditorPage })))
const VariantEditorPage = lazy(() => import('./pages/editors').then(({ VariantEditorPage }) => ({ default: VariantEditorPage })))
const PricesPage = lazy(() => import('./pages/prices-page').then(({ PricesPage }) => ({ default: PricesPage })))
const PriceManagementPage = lazy(() => import('./pages/prices-page').then(({ PriceManagementPage }) => ({ default: PriceManagementPage })))
const SuppliersPage = lazy(() => import('./pages/suppliers-page').then(({ SuppliersPage }) => ({ default: SuppliersPage })))
const BrandsPage = lazy(() => import('./pages/brands-page').then(({ BrandsPage }) => ({ default: BrandsPage })))
const StockPage = lazy(() => import('./pages/stock-page').then(({ StockPage }) => ({ default: StockPage })))
const PurchaseReceiptPage = lazy(() => import('./pages/purchase-receipt-page').then(({ PurchaseReceiptPage }) => ({ default: PurchaseReceiptPage })))
const StockReconciliationPage = lazy(() => import('./pages/stock-reconciliation-page').then(({ StockReconciliationPage }) => ({ default: StockReconciliationPage })))
const PosPage = lazy(() => import('./pages/pos-page').then(({ PosPage }) => ({ default: PosPage })))
const PosShiftsPage = lazy(() => import('./pages/pos-shifts-page').then(({ PosShiftsPage }) => ({ default: PosShiftsPage })))
const QuotationsPage = lazy(() => import('./pages/quotations-page').then(({ QuotationsPage }) => ({ default: QuotationsPage })))
const QuotationEditorPage = lazy(() => import('./pages/quotations-page').then(({ QuotationEditorPage }) => ({ default: QuotationEditorPage })))
const SalesOrdersPage = lazy(() => import('./pages/sales-orders-page').then(({ SalesOrdersPage }) => ({ default: SalesOrdersPage })))
const ItemsPage = lazy(() => import('./pages/catalog-pages').then(({ ItemsPage }) => ({ default: ItemsPage })))
const VariantsPage = lazy(() => import('./pages/catalog-pages').then(({ VariantsPage }) => ({ default: VariantsPage })))
const DocTypesPage = lazy(() => import('./pages/catalog-pages').then(({ DocTypesPage }) => ({ default: DocTypesPage })))
const SettingsPage = lazy(() => import('./pages/settings-page').then(({ SettingsPage }) => ({ default: SettingsPage })))
const HomePage = lazy(() => import('./pages/home-page').then(({ HomePage }) => ({ default: HomePage })))
const PendingPage = lazy(() => import('./pages/pending-page').then(({ PendingPage }) => ({ default: PendingPage })))

function App() {
  const { t } = useTranslation()
  const [profiles, setProfiles] = useState(readProfiles)
  const [connection, setConnection] = useState<ConnectionProfile | null>(null)
  const [refreshOnLogin, setRefreshOnLogin] = useState(false)
  const [restoring, setRestoring] = useState(true)
  const sharedConnection = useMemo(() => readSharedConnection(window.location.search, window.location.hash), [])

  useEffect(() => {
    if (sharedConnection) { setRestoring(false); return }
    restoreLocalSession().then(setConnection).finally(() => setRestoring(false))
  }, [sharedConnection])

  useEffect(() => {
    function syncSession(event: StorageEvent) {
      if (event.key !== localSessionStorageKey) return
      if (event.newValue === null) setConnection(null)
      else void restoreLocalSession().then(setConnection)
    }
    window.addEventListener('storage', syncSession)
    return () => window.removeEventListener('storage', syncSession)
  }, [])

  async function unlock(profile: ConnectionProfile) {
    await startLocalSession(profile)
    setRefreshOnLogin(readAppPreferences().refreshCachesOnLogin)
    setConnection(profile)
  }

  async function lock() {
    await clearLocalSession()
    setConnection(null)
  }

  if (restoring) {
    return <main className="flex min-h-screen items-center justify-center p-4"><div className="flex items-center gap-2 muted"><Spinner /> {t('common.loading')}</div></main>
  }

  if (!connection) {
    return <ConnectionScreen profiles={profiles} onUnlock={unlock} onProfilesChange={setProfiles} />
  }

  return <AppShell connection={connection} onLock={lock} refreshOnLogin={refreshOnLogin} onCacheRefreshStarted={() => setRefreshOnLogin(false)} />
}

async function refreshCachesAfterLogin(profile: ConnectionProfile, permissions: PermissionSnapshot, cacheScope: string) {
  const client = createErpNextClient(profile)
  const ids: ManagedCacheId[] = ['products', 'variants', 'uom', 'prices', 'priceLists', 'stock', 'suppliers', 'customers', 'doctypes', 'posContext', 'shifts', 'salesOrders', 'quotations']
  let activeProfile: PosProfile | undefined
  const profileName = readPosPreferences(profile.id).profileName
  if (profileName && canRefreshCache(permissions, 'posContext')) {
    try { activeProfile = await client.getDocument<PosProfile>('POS Profile', profileName) }
    catch { /* Context-specific caches are skipped when the selected POS Profile is unavailable. */ }
  }
  const context = { client, profileId: cacheScope, activeProfile, date: new Date().toISOString().slice(0, 10) }
  const refreshable = ids.filter((id) => canRefreshCache(permissions, id) && (activeProfile?.company || (id !== 'salesOrders' && id !== 'quotations')))
  await Promise.allSettled(refreshable.map((id) => runManagedCacheRefresh(id, context)))
}

function AppShell({ connection, onLock, refreshOnLogin, onCacheRefreshStarted }: { connection: ConnectionProfile; onLock: () => void; refreshOnLogin: boolean; onCacheRefreshStarted: () => void }) {
  const client = useMemo(() => createErpNextClient(connection), [connection])
  return <PermissionsProvider client={client}><AppShellContent connection={connection} client={client} onLock={onLock} refreshOnLogin={refreshOnLogin} onCacheRefreshStarted={onCacheRefreshStarted} /></PermissionsProvider>
}

function AppShellContent({ connection, client, onLock, refreshOnLogin, onCacheRefreshStarted }: { connection: ConnectionProfile; client: ReturnType<typeof createErpNextClient>; onLock: () => void; refreshOnLogin: boolean; onCacheRefreshStarted: () => void }) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const { snapshot, loading, error, refresh, cacheScope } = usePermissions()
  const profileId = cacheScope ?? connection.id
  const location = useLocation()
  const routeAllowed = Boolean(snapshot && canVisitRoute(snapshot, location.pathname))
  const sharedDocument = snapshot && !routeAllowed ? routeDocument(location.pathname) : null
  const sharedPermission = useDocumentPermissions(client, sharedDocument?.doctype ?? '', sharedDocument?.name, ['read'])
  const canOpenRoute = routeAllowed || Boolean(sharedDocument && sharedPermission.can('read'))
  const checkingRoute = loading || Boolean(sharedDocument && sharedPermission.loading)
  const routeError = error || (sharedDocument && sharedPermission.error ? sharedPermission.error.message : null)
  const [confirmLock, setConfirmLock] = useState(false)
  const [appPreferences, setAppPreferences] = useState<AppPreferences>(() => readAppPreferences())
  const sidebarCollapsed = appPreferences.sidebarCollapsed

  useEffect(() => {
    const onPreferencesChanged = (event: Event) => {
      const detail = (event as CustomEvent<AppPreferences>).detail
      if (detail) setAppPreferences(detail)
    }
    window.addEventListener('mauricio-app-preferences-changed', onPreferencesChanged)
    return () => window.removeEventListener('mauricio-app-preferences-changed', onPreferencesChanged)
  }, [])

  useEffect(() => {
    document.documentElement.dataset.density = appPreferences.density
  }, [appPreferences])

  useEffect(() => { markPerformance('app-shell-ready') }, [])
  useEffect(() => {
    if (!snapshot || !cacheScope || !refreshOnLogin) return
    onCacheRefreshStarted()
    void refreshCachesAfterLogin(connection, snapshot, cacheScope).then(() => queryClient.invalidateQueries({ predicate: (query) => query.queryKey.includes(cacheScope) }))
  }, [snapshot, cacheScope, refreshOnLogin, onCacheRefreshStarted, connection, queryClient])
  const requestLock = () => setConfirmLock(true)
  const lockSession = () => { setConfirmLock(false); onLock() }
  return <GlobalSearch profileId={profileId}><div className={`min-h-screen lg:flex${sidebarCollapsed ? ' app-shell-sidebar-collapsed' : ''}`}>
    {snapshot && <LocalCachePrefetch profileId={profileId} />}
    <MobileNavigation onLock={requestLock} client={client} />
    <aside className="app-sidebar border-b border-slate-200 bg-white lg:min-h-screen lg:border-b-0 lg:border-r">
      <div className="app-sidebar-brand"><Link className="app-sidebar-brand-home" to="/" aria-label={t('common.appName')}><img className="app-brand-logo" src="/icon-192.png" alt="" /><div className="app-sidebar-brand-copy"><p className="app-brand-name">{t('common.appName')}</p><p className="app-brand-caption">{t('common.appCaption')}</p></div></Link><IconButton className="app-sidebar-collapse-toggle" type="button" variant="secondary" label={sidebarCollapsed ? t('navigation.unlockSidebar') : t('navigation.lockSidebar')} aria-pressed={sidebarCollapsed} onClick={() => setAppPreferences(writeAppPreferences({ ...appPreferences, sidebarCollapsed: !sidebarCollapsed }))} icon={<SidebarIcon name={sidebarCollapsed ? 'chevronRight' : 'chevronLeft'} />} /></div>
      <div className="app-sidebar-profile"><span className="app-sidebar-eyebrow">{t('navigation.activeConnection')}</span><strong title={connection.label}>{connection.label}</strong><small title={connection.baseUrl}>{connection.baseUrl.replace(/^https?:\/\//, '')}</small><ConnectionStatus client={client} /></div>
      <nav className="app-sidebar-nav" aria-label={t('navigation.main')}><DesktopNavigation collapsed={sidebarCollapsed} /></nav>
      <div className="app-sidebar-footer"><div className="app-sidebar-footer-actions"><NavLink to="/settings" className="app-sidebar-settings-link" ariaLabel={t('navigation.settings')}><span className="app-sidebar-settings-icon"><SidebarIcon name="settings" /></span><span className="app-sidebar-settings-label">{t('navigation.settings')}</span></NavLink><ThemeModeToggle /><LanguageSelector compact={sidebarCollapsed} className="app-sidebar-language-selector" /><button className="app-sidebar-lock" type="button" aria-label={t('navigation.lock')} onClick={requestLock}><span>{t('navigation.lock')}</span><SidebarIcon name="logout" /></button></div></div>
    </aside>
    <main className="min-w-0 flex-1"><div className="mx-auto max-w-[1600px] p-4 sm:p-6 lg:p-8">{snapshot && <WorkspaceNavigation />}<RouteErrorBoundary onLock={requestLock}><Suspense fallback={<div className="flex min-h-[16rem] items-center justify-center p-6"><div className="flex items-center gap-2 muted"><Spinner /> {t('common.loading')}</div></div>}>{location.pathname !== '/settings' && !canOpenRoute ? <div className="card p-5" role="status"><h1 className="text-lg font-semibold">{t(checkingRoute ? 'settings.permissions.loading' : routeError ? 'settings.permissions.failed' : 'settings.permissions.denied')}</h1><p className="muted">{routeError || t(snapshot ? 'settings.permissions.deniedDescription' : 'settings.permissions.unverified')}</p>{location.pathname === '/brands' && snapshot && <Button type="button" onClick={() => void refresh()} disabled={loading}>{t('settings.permissions.refresh')}</Button>}{!snapshot && !loading && <Button onClick={() => void refresh()}>{t('settings.permissions.retry')}</Button>}{sharedDocument && sharedPermission.error && <Button onClick={() => void sharedPermission.retry()}>{t('settings.permissions.retry')}</Button>} <Link to="/settings">{t('settings.title')}</Link></div> : <Routes>
        <Route path="/" element={<DefaultLandingPage client={client} profileId={profileId} route={appPreferences.landingRoute} />} />
        <Route path="/pos" element={<PosPage client={client} profileId={profileId} />} />
        <Route path="/pos/ventas" element={<SalesOrdersPage client={client} profileId={profileId} />} />
        <Route path="/pos/ventas/nueva" element={<SalesOrdersPage client={client} profileId={profileId} />} />
        <Route path="/pos/ventas/:name/editar" element={<SalesOrdersPage client={client} profileId={profileId} />} />
        <Route path="/pos/cotizaciones" element={<QuotationsPage client={client} profileId={profileId} />} />
        <Route path="/pos/cotizaciones/nueva" element={<QuotationEditorPage client={client} profileId={profileId} />} />
        <Route path="/pos/cotizaciones/:name/editar" element={<QuotationEditorPage client={client} profileId={profileId} />} />
        <Route path="/pos/turnos" element={<PosShiftsPage client={client} />} />
        <Route path="/items" element={<ItemsPage client={client} profileId={profileId} />} />
        <Route path="/items/new" element={<ItemEditorPage client={client} profileId={profileId} />} />
        <Route path="/items/:name" element={<ItemEditorPage client={client} profileId={profileId} />} />
        <Route path="/items/:name/uoms" element={<UomEditorPage client={client} profileId={profileId} />} />
        <Route path="/variants" element={<VariantsPage client={client} profileId={profileId} />} />
        <Route path="/variants/new" element={<VariantEditorPage client={client} profileId={profileId} />} />
        <Route path="/variants/:name" element={<VariantEditorPage client={client} profileId={profileId} />} />
        <Route path="/prices" element={<PricesPage client={client} profileId={profileId} />} />
        <Route path="/pendientes" element={<PendingPage client={client} profileId={profileId} />} />
        <Route path="/prices/manage/:itemName" element={<PriceManagementPage client={client} profileId={profileId} />} />
        <Route path="/stock" element={<StockPage client={client} profileId={profileId} />} />
        <Route path="/stock/receipt" element={<PurchaseReceiptPage client={client} profileId={profileId} />} />
        <Route path="/stock/reconciliation" element={<StockReconciliationPage client={client} profileId={profileId} />} />
        <Route path="/suppliers" element={<SuppliersPage client={client} profileId={profileId} />} />
        <Route path="/brands" element={<BrandsPage client={client} profileId={profileId} />} />
        <Route path="/doctypes" element={<DocTypesPage client={client} profileId={profileId} />} />
        <Route path="/settings" element={<SettingsPage connection={connection} cacheProfileId={profileId} onLock={requestLock} />} />
      </Routes>}</Suspense></RouteErrorBoundary></div></main>
    <AlertDialog open={confirmLock} onOpenChange={setConfirmLock}><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>{t('navigation.lockConfirmTitle')}</AlertDialogTitle><AlertDialogDescription>{t('navigation.lockConfirmDescription')}</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel asChild><Button variant="secondary">{t('common.cancel')}</Button></AlertDialogCancel><AlertDialogAction asChild><Button variant="danger" onClick={lockSession}>{t('navigation.lockConfirmAction')}</Button></AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
  </div></GlobalSearch>
}

function DefaultLandingPage({ client, profileId, route }: { client: ReturnType<typeof createErpNextClient>; profileId: string; route: AppPreferences['landingRoute'] }) {
  const { snapshot } = usePermissions()
  const { t } = useTranslation()
  const homeCaches: ManagedCacheId[] = ['products', 'variants', 'prices', 'stock', 'salesOrders', 'quotations', 'shifts']
  if (route === '/') {
    if (homeCaches.every((id) => canRefreshCache(snapshot, id))) return <HomePage client={client} profileId={profileId} />
    return <section className="card p-5"><h1 className="text-xl font-semibold">{t('navigation.home')}</h1><p className="muted">{t('settings.permissions.homeLimited')}</p><div className="mb-4"><WebAppInstallButton /></div><nav className="flex flex-wrap gap-3">{[['/pos', 'navigation.pos'], ['/items', 'navigation.products'], ['/prices', 'navigation.prices'], ['/stock', 'navigation.stock'], ['/settings', 'settings.title']].filter(([path]) => canVisitRoute(snapshot, path)).map(([path, label]) => <Link className="button button-secondary" key={path} to={path}>{t(label as 'navigation.pos')}</Link>)}</nav></section>
  }
  if (!canVisitRoute(snapshot, route)) return <Navigate to="/" replace />
  return <Navigate to={route} replace />
}

function LocalCachePrefetch({ profileId }: { profileId: string }) {
  const queryClient = useQueryClient()
  useEffect(() => {
    void Promise.all([readItemCatalog(profileId), readItemPriceCatalog(profileId), readVariantCatalogOrItems(profileId)]).then(([items, prices, variants]) => {
      queryClient.setQueryData(queryKeys.catalog.item(profileId), items)
      queryClient.setQueryData(queryKeys.catalog.price(profileId), prices)
      queryClient.setQueryData(queryKeys.catalog.variant(profileId), variants)
      markPerformance('local-cache-ready')
    })
  }, [profileId, queryClient])
  return null
}

export default App
