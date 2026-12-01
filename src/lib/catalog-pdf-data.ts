import { flattenVariantHierarchy } from './variant-cache'
import type { ItemPrice, VariantAttribute, VariantItem } from './types'

export type CatalogPdfKind = 'products' | 'variants' | 'prices'
export type CatalogPdfField = 'image' | 'itemName' | 'itemCode' | 'itemGroup' | 'brand' | 'template' | 'attributes' | 'tags' | 'uom' | 'barcodes' | 'priceList' | 'priceType' | 'rate' | 'currency' | 'supplier' | 'customer' | 'validity' | 'status'
export type CatalogPdfRowKind = 'item' | 'price' | 'unlinked-price'

export type CatalogPdfFieldDefinition = { id: Exclude<CatalogPdfField, 'image' | 'itemCode'>; label: string; defaultSelected: boolean }
export type CatalogPdfRow = { item: VariantItem; price?: ItemPrice; kind: CatalogPdfRowKind; depth: number; imageKey: string }

const active = (value: unknown) => value !== true && value !== 1 && value !== '1'

export function getCatalogPdfFields(kind: CatalogPdfKind, labels: Record<CatalogPdfField, string>): CatalogPdfFieldDefinition[] {
  const fields: Record<CatalogPdfKind, Array<[CatalogPdfFieldDefinition['id'], boolean]>> = {
    products: [['itemName', true], ['itemGroup', true], ['brand', true], ['tags', false], ['uom', true], ['status', false]],
    variants: [['itemName', true], ['template', true], ['attributes', true], ['tags', false], ['uom', true], ['barcodes', false], ['status', false]],
    prices: [['itemName', true], ['template', false], ['attributes', false], ['tags', false], ['priceList', true], ['priceType', true], ['rate', true], ['currency', true], ['uom', true], ['supplier', false], ['customer', false], ['validity', false], ['status', false]],
  }
  return fields[kind].map(([id, defaultSelected]) => ({ id, label: labels[id], defaultSelected }))
}

export function buildCatalogPdfRows(kind: CatalogPdfKind, items: VariantItem[], prices: ItemPrice[], includeDisabled: boolean): CatalogPdfRow[] {
  const visibleItems = items.filter((item) => includeDisabled || active(item.disabled))
  const hierarchy = flattenVariantHierarchy(visibleItems)
  const itemCodes = new Set(visibleItems.map((item) => item.name))
  const allItemCodes = new Set(items.map((item) => item.name))
  const pricesByItem = new Map<string, ItemPrice[]>()
  for (const price of prices) {
    if (!price.item_code || !itemCodes.has(price.item_code)) continue
    const list = pricesByItem.get(price.item_code) ?? []
    list.push(price)
    pricesByItem.set(price.item_code, list)
  }

  const rows: CatalogPdfRow[] = []
  for (const entry of hierarchy) {
    const itemPrices = (pricesByItem.get(entry.item.name) ?? []).slice().sort((a, b) => (a.price_list ?? '').localeCompare(b.price_list ?? '') || a.name.localeCompare(b.name))
    if (kind !== 'prices' || itemPrices.length === 0) {
      rows.push({ item: entry.item, kind: 'item', depth: entry.depth, imageKey: entry.item.image ? entry.item.name : '' })
      continue
    }
    itemPrices.forEach((price, index) => rows.push({ item: entry.item, price, kind: 'price', depth: entry.depth, imageKey: index === 0 && entry.item.image ? entry.item.name : '' }))
  }

  if (kind === 'prices') {
    const itemMap = new Map(visibleItems.map((item) => [item.name, item]))
    const unlinked = prices.filter((price) => price.item_code && !allItemCodes.has(price.item_code) && !itemMap.has(price.item_code)).slice().sort((a, b) => (a.item_code ?? '').localeCompare(b.item_code ?? '') || (a.price_list ?? '').localeCompare(b.price_list ?? ''))
    for (const price of unlinked) {
      const item: VariantItem = { name: price.item_code!, item_name: price.item_code!, item_code: price.item_code }
      rows.push({ item, price, kind: 'unlinked-price', depth: 0, imageKey: '' })
    }
  }

  return rows
}

function formatAttributes(attributes: VariantAttribute[] | undefined) {
  return (attributes ?? []).map((attribute) => attribute.attribute_value ? `${attribute.attribute}: ${attribute.attribute_value}` : attribute.attribute).filter(Boolean).join(', ')
}

export function catalogPdfFieldValue(field: CatalogPdfFieldDefinition['id'], row: CatalogPdfRow, formatRate: (price: ItemPrice) => string, labels: { buy: string; sell: string; disabled: string; active: string; unknownItem: string }) {
  const { item, price } = row
  switch (field) {
    case 'itemName': return `${row.kind === 'unlinked-price' ? labels.unknownItem : item.item_name || item.name}\n${item.item_code || item.name}`
    case 'itemGroup': return item.item_group || ''
    case 'brand': return item.brand || ''
    case 'template': return item.variant_of || (item.has_variants ? item.name : '')
    case 'attributes': return formatAttributes(item.attributes)
    case 'tags': return (item.tags ?? []).filter(Boolean).join('\n')
    case 'uom': return price?.uom || item.stock_uom || ''
    case 'barcodes': return (item.barcodes ?? (typeof item.barcode === 'string' ? [item.barcode] : [])).filter(Boolean).join(', ')
    case 'priceList': return price?.price_list || ''
    case 'priceType': return price ? (price.buying ? labels.buy : price.selling ? labels.sell : '') : ''
    case 'rate': return price ? formatRate(price) : ''
    case 'currency': return price?.currency || ''
    case 'supplier': return price?.supplier || ''
    case 'customer': return price?.customer || ''
    case 'validity': return price ? [price.valid_from, price.valid_upto].filter(Boolean).join(' – ') : ''
    case 'status': return active(item.disabled) ? labels.active : labels.disabled
  }
}
