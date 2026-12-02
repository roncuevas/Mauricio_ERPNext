import { Download } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button, Notice } from './ui'
import { Checkbox, CheckboxIndicator } from './ui/checkbox'
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from './ui/sheet'
import { usePermissions } from './permissions-provider'
import { buildCatalogPdfRows, catalogPdfFieldValue, getCatalogPdfFields, type CatalogPdfField, type CatalogPdfKind } from '../lib/catalog-pdf-data'
import { readPosContextCache } from '../lib/cache-manager'
import { readPosPreferences } from '../lib/pos-preferences'
import { readProductImages } from '../lib/product-image-cache'
import type { createErpNextClient } from '../lib/erpnext'
import type { ItemPrice, VariantItem } from '../lib/types'

type Client = ReturnType<typeof createErpNextClient>

export function CatalogPdfExport({ client, kind, profileId, items, prices = [], updatedAt }: { client: Client; kind: CatalogPdfKind; profileId: string; items: VariantItem[]; prices?: ItemPrice[]; updatedAt?: string }) {
  const { t, i18n } = useTranslation()
  const { snapshot } = usePermissions()
  const [open, setOpen] = useState(false)
  const [selected, setSelected] = useState<Set<CatalogPdfField>>(new Set())
  const [includeImages, setIncludeImages] = useState(false)
  const [includeDisabled, setIncludeDisabled] = useState(false)
  const [includeBuyingPrices, setIncludeBuyingPrices] = useState(true)
  const [includeSellingPrices, setIncludeSellingPrices] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const catalogLabel = t(`catalogPdf.${kind}` as 'catalogPdf.products' | 'catalogPdf.variants' | 'catalogPdf.prices')
  const labels: Record<CatalogPdfField, string> = useMemo(() => ({
    image: t('catalogPdf.image'), itemName: t('catalogPdf.itemName'), itemCode: t('catalogPdf.itemCode'), itemGroup: t('catalogPdf.itemGroup'), brand: t('catalogPdf.brand'),
    template: t('catalogPdf.template'), attributes: t('catalogPdf.attributes'), tags: t('catalogPdf.tags'), uom: t('catalogPdf.uom'), barcodes: t('catalogPdf.barcodes'), priceList: t('catalogPdf.priceList'),
    priceType: t('catalogPdf.priceType'), rate: t('catalogPdf.rate'), currency: t('catalogPdf.currency'), supplier: t('catalogPdf.supplier'), customer: t('catalogPdf.customer'),
    validity: t('catalogPdf.validity'), status: t('catalogPdf.status'),
  }), [t])
  const definitions = useMemo(() => getCatalogPdfFields(kind, labels), [kind, labels])
  const rows = useMemo(() => {
    const catalogRows = buildCatalogPdfRows(kind, items, prices, includeDisabled)
    if (kind !== 'prices') return catalogRows
    return catalogRows.filter((row) => row.kind === 'item' || (includeBuyingPrices && (row.price?.buying === true || row.price?.buying === 1)) || (includeSellingPrices && (row.price?.selling === true || row.price?.selling === 1)))
  }, [kind, items, prices, includeDisabled, includeBuyingPrices, includeSellingPrices])
  const selectedDefinitions = definitions.filter((field) => selected.has(field.id))

  useEffect(() => {
    if (!open) return
    setSelected(new Set(definitions.filter((field) => field.defaultSelected).map((field) => field.id)))
    setIncludeImages(false)
    setIncludeDisabled(false)
    setIncludeBuyingPrices(true)
    setIncludeSellingPrices(true)
    setError('')
    setMessage('')
  }, [open, definitions])

  function toggleField(field: CatalogPdfField, checked: boolean) {
    setSelected((current) => {
      const next = new Set(current)
      if (checked) next.add(field)
      else next.delete(field)
      return next
    })
  }

  async function download() {
    if (!rows.length || !selected.has('itemName')) return
    setBusy(true)
    setError('')
    setMessage('')
    try {
      const userIdIsEmail = Boolean(snapshot?.user?.includes('@'))
      const [userProfile, posContext] = await Promise.all([
        snapshot?.user && !userIdIsEmail ? client.getUserProfile(snapshot.user).catch(() => null) : Promise.resolve(null),
        readPosContextCache(profileId),
      ])
      const userEmail = userProfile?.email?.trim() || (userIdIsEmail ? snapshot?.user : undefined)
      const savedPosProfile = readPosPreferences(profileId).profileName
      const posProfile = posContext?.data.profiles.find((profile) => profile.name === savedPosProfile) ?? posContext?.data.profiles[0]
      const imageNames = includeImages ? Array.from(new Set(rows.filter((row) => row.imageKey && row.item.image).map((row) => row.imageKey))) : []
      const records = includeImages ? await readProductImages(profileId, imageNames) : []
      const imageUrls = new Map(items.map((item) => [item.name, item.image]))
      const images = records.filter((record) => imageUrls.get(record.itemName) === record.url).map(({ itemName, blob }) => ({ itemName, blob }))
      const { generateCatalogPdf } = await import('../lib/catalog-pdf')
      const result = await generateCatalogPdf({
        kind, title: t('catalogPdf.title', { catalog: catalogLabel }), updatedAt, locale: i18n.language === 'en' ? 'en-US' : 'es-MX',
        fields: selectedDefinitions, includeImages, rows, images, footer: { company: posProfile?.company, email: userEmail },
        labels: { image: labels.image, buy: t('catalogPdf.buy'), sell: t('catalogPdf.sell'), disabled: t('catalogPdf.disabled'), active: t('catalogPdf.active'), unknownItem: t('catalogPdf.unknownItem'), generated: t('catalogPdf.generated'), page: t('catalogPdf.page') },
      })
      const objectUrl = URL.createObjectURL(result.blob)
      const link = document.createElement('a')
      link.href = objectUrl
      link.download = result.filename
      document.body.appendChild(link)
      link.click()
      link.remove()
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000)
      setMessage(result.missingImages ? t('catalogPdf.missingImages', { count: result.missingImages }) : t('catalogPdf.success'))
    } catch {
      setError(t('catalogPdf.error'))
    } finally {
      setBusy(false)
    }
  }

  const preview = rows.find((row) => row.price) ?? rows[0]
  return <>
    <Button type="button" variant="secondary" disabled={!items.length} onClick={() => setOpen(true)}><Download aria-hidden="true" className="mr-2 size-4" />{t('catalogPdf.export')}</Button>
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetContent side="right" className="overflow-hidden">
        <SheetHeader>
          <SheetTitle>{t('catalogPdf.title', { catalog: catalogLabel })}</SheetTitle>
          <SheetDescription>{t('catalogPdf.description')}</SheetDescription>
        </SheetHeader>
        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto py-2">
          <p className="text-sm font-medium text-[var(--color-heading)]">{t('catalogPdf.records', { count: rows.length })}</p>
          <fieldset className="space-y-2">
            <legend className="mb-2 text-sm font-semibold">{t('catalogPdf.fields')}</legend>
            {definitions.map((field) => <label className="flex items-center gap-2.5 text-sm" key={field.id}>
              <Checkbox className="data-[state=checked]:text-white" checked={selected.has(field.id)} disabled={field.id === 'itemName'} onCheckedChange={(checked) => toggleField(field.id, checked === true)} aria-label={field.label}>
                <CheckboxIndicator />
              </Checkbox>
              <span>{field.label}{field.id === 'itemName' && <span className="ml-1 text-xs text-[var(--color-muted)]">({t('catalogPdf.requiredField')})</span>}</span>
            </label>)}
          </fieldset>
          <div className="space-y-3 border-t border-[var(--color-border-subtle)] pt-4">
            {kind === 'prices' && <div>
              <label className="flex items-center gap-2.5 text-sm">
                <Checkbox className="data-[state=checked]:text-white" checked={includeBuyingPrices} onCheckedChange={(checked) => setIncludeBuyingPrices(checked === true)} aria-label={t('catalogPdf.includeBuyingPrices')}><CheckboxIndicator /></Checkbox>
                <span>{t('catalogPdf.includeBuyingPrices')}</span>
              </label>
              <label className="mt-2 flex items-center gap-2.5 text-sm">
                <Checkbox className="data-[state=checked]:text-white" checked={includeSellingPrices} onCheckedChange={(checked) => setIncludeSellingPrices(checked === true)} aria-label={t('catalogPdf.includeSellingPrices')}><CheckboxIndicator /></Checkbox>
                <span>{t('catalogPdf.includeSellingPrices')}</span>
              </label>
              <p className="ml-6 mt-1 text-xs text-[var(--color-muted)]">{t('catalogPdf.priceTypesHint')}</p>
            </div>}
            <label className="flex items-center gap-2.5 text-sm">
              <Checkbox className="data-[state=checked]:text-white" checked={includeImages} onCheckedChange={(checked) => setIncludeImages(checked === true)} aria-label={t('catalogPdf.includeImages')}><CheckboxIndicator /></Checkbox>
              <span>{t('catalogPdf.includeImages')}</span>
            </label>
            {includeImages && <p className="ml-6 text-xs text-[var(--color-muted)]">{t('catalogPdf.imageNote')}</p>}
            <label className="flex items-center gap-2.5 text-sm">
              <Checkbox className="data-[state=checked]:text-white" checked={includeDisabled} onCheckedChange={(checked) => setIncludeDisabled(checked === true)} aria-label={t('catalogPdf.includeDisabled')}><CheckboxIndicator /></Checkbox>
              <span>{t('catalogPdf.includeDisabled')}</span>
            </label>
          </div>
          <section className="border-t border-[var(--color-border-subtle)] pt-4" aria-label={t('catalogPdf.preview')}>
            <h3 className="mb-2 text-sm font-semibold">{t('catalogPdf.preview')}</h3>
            {preview ? <dl className="grid gap-1.5 rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-surface-muted)] p-3 text-xs">
              {selectedDefinitions.map((field) => <div className="grid grid-cols-[minmax(5rem,auto)_1fr] gap-2" key={field.id}><dt className="font-medium text-[var(--color-muted)]">{field.label}</dt><dd className="break-words whitespace-pre-line text-[var(--color-ink)]">{catalogPdfFieldValue(field.id, preview, (price) => price.price_list_rate == null ? '' : Number(price.price_list_rate).toLocaleString(i18n.language), { buy: t('catalogPdf.buy'), sell: t('catalogPdf.sell'), disabled: t('catalogPdf.disabled'), active: t('catalogPdf.active'), unknownItem: t('catalogPdf.unknownItem') }) || '—'}</dd></div>)}
            </dl> : <p className="text-sm text-[var(--color-muted)]">{t('catalogPdf.previewEmpty')}</p>}
          </section>
          {error && <Notice>{error}</Notice>}
          {message && <Notice tone="info">{message}</Notice>}
        </div>
        <SheetFooter className="border-t border-[var(--color-border-subtle)] pt-4">
          <Button type="button" disabled={!rows.length || busy || kind === 'prices' && !includeBuyingPrices && !includeSellingPrices} loading={busy} onClick={() => void download()}>{busy ? t('catalogPdf.generating') : t('catalogPdf.generate')}<Download aria-hidden="true" className="ml-2 size-4" /></Button>
          <Button type="button" variant="secondary" disabled={busy} onClick={() => setOpen(false)}>{t('common.cancel')}</Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  </>
}
