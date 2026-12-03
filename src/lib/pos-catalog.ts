import { formatMoney } from './pos'
import type { CachedItem, ItemPrice, ItemUom } from './types'

export type PriceIndex = Map<string, ItemPrice[]>

export function findItemsByBarcode(items: CachedItem[], barcode: string) {
  const value = barcode.trim().toLocaleLowerCase()
  if (!value) return []
  return items.filter((item) => {
    const codes = [item.barcode, ...(Array.isArray(item.barcodes) ? item.barcodes.map((entry) => typeof entry === 'object' && entry ? (entry as { barcode?: unknown }).barcode : entry) : [])]
    return codes.some((code) => String(code ?? '').trim().toLocaleLowerCase() === value)
  })
}

export function buildPriceIndex(prices: ItemPrice[], priceList?: string): PriceIndex {
  const index: PriceIndex = new Map()
  prices.filter((price) => price.selling && (!priceList || price.price_list === priceList)).forEach((price) => {
    const key = price.item_code || ''
    if (!key) return
    index.set(key, [...(index.get(key) ?? []), price])
  })
  return index
}

export function defaultUom(item: CachedItem): ItemUom {
  return item.uoms?.find((uom) => uom.uom === item.sales_uom) ?? item.uoms?.find((uom) => uom.uom === item.stock_uom) ?? { uom: item.stock_uom || item.sales_uom || '', conversion_factor: 1 }
}

export function uomOptionLabel(item: CachedItem, uom: ItemUom) {
  const defaultUomName = defaultUom(item).uom
  if (uom.uom === defaultUomName) return `${uom.uom} · Default`
  return `${uom.uom} · ${uom.conversion_factor} ${item.stock_uom || defaultUomName}`
}

const nameSeparators = /^[\s\-–—·:,/|]+/
const compact = (value: string) => value.toLocaleLowerCase().replace(/\s+/g, '')

/**
 * Describes a variant by what sets it apart from its template: the template name is removed from the
 * variant name, attributes already visible in that label are dropped, and the brand only appears when
 * it differs from the template's.
 */
export function variantDisplay(template: CachedItem, item: CachedItem) {
  const fullName = item.item_name || item.name
  const baseName = template.item_name || template.name
  const suffix = baseName && fullName.toLocaleLowerCase().startsWith(baseName.toLocaleLowerCase()) ? fullName.slice(baseName.length).replace(nameSeparators, '').trim() : ''
  const attributeValues = (item.attributes ?? []).map((attribute) => String(attribute.attribute_value ?? '').trim()).filter(Boolean)
  const label = suffix || attributeValues.join(' · ') || fullName
  const details = (item.attributes ?? []).filter((attribute) => {
    const value = compact(String(attribute.attribute_value ?? ''))
    return value && !compact(label).includes(value)
  }).map((attribute) => `${attribute.attribute}: ${attribute.attribute_value}`)
  if (item.brand && item.brand !== template.brand) details.push(item.brand)
  return { label, details }
}

export function priceForUom(item: CachedItem, uom: string, prices: ItemPrice[], priceList?: string) {
  const matches = prices.filter((price) => [item.name, item.item_code].includes(price.item_code) && price.selling && (!priceList || price.price_list === priceList))
  return priceForUomFromMatches(item, uom, matches)
}

export function priceForUomFromIndex(item: CachedItem, uom: string, index: PriceIndex) {
  const matches = [item.name, item.item_code].flatMap((code) => code ? index.get(code) ?? [] : [])
  return priceForUomFromMatches(item, uom, matches)
}

function priceForUomFromMatches(item: CachedItem, uom: string, matches: ItemPrice[]) {
  const exact = matches.find((price) => (price.uom || item.stock_uom) === uom)
  if (exact) return Number(exact.price_list_rate ?? 0)
  if (uom === item.stock_uom) return Number(matches.find((price) => !price.uom)?.price_list_rate ?? 0)
  return 0
}

/** ERPNext's POS treats a missing or zero rate as "Price is not set"; mirror that for display. */
export function sellablePrice(price: number) {
  return Number.isFinite(price) && price > 0 ? price : null
}

/**
 * Mirrors ERPNext v16 POS `get_items`: use the Item Price for the requested UOM, otherwise convert the
 * stock-UOM price with the UOM's conversion factor.
 */
export function posPriceForUom(item: CachedItem, uom: ItemUom, prices: ItemPrice[], priceList?: string, priceNotUomDependent?: boolean) {
  const exact = sellablePrice(priceForUom(item, uom.uom, prices, priceList))
  if (exact !== null || !item.stock_uom || uom.uom === item.stock_uom) return exact
  const stockPrice = sellablePrice(priceForUom(item, item.stock_uom, prices, priceList))
  if (stockPrice === null || priceNotUomDependent === undefined) return null
  if (priceNotUomDependent) return stockPrice
  const conversionFactor = Number(uom.conversion_factor)
  return Number.isFinite(conversionFactor) && conversionFactor > 0 ? stockPrice * conversionFactor : null
}

/** ERPNext's hide_unavailable_items keeps non-stock items and drops stock items without stock in the profile warehouse. */
export function isAvailableForSale(item: CachedItem, hideUnavailable: boolean) {
  return !hideUnavailable || !item.stock_known || item.is_stock_item === 0 || item.is_stock_item === false || Number(item.available_qty ?? 0) > 0
}

export function defaultPrice(item: CachedItem, prices: ItemPrice[], priceList?: string) {
  return priceForUom(item, defaultUom(item).uom, prices, priceList)
}

export function variantPriceRange(variants: CachedItem[], prices: ItemPrice[], priceList: string | undefined, currency: string) {
  const codes = new Set(variants.flatMap((variant) => [variant.name, variant.item_code].filter(Boolean)))
  const rates = prices.filter((price) => price.selling && codes.has(price.item_code || '') && (!priceList || price.price_list === priceList)).map((price) => Number(price.price_list_rate ?? 0)).filter((rate) => Number.isFinite(rate) && rate > 0)
  if (!rates.length) return undefined
  const minimum = Math.min(...rates)
  const maximum = Math.max(...rates)
  return minimum === maximum ? formatMoney(minimum, currency) : `${formatMoney(minimum, currency)} – ${formatMoney(maximum, currency)}`
}

export type StockLevel = 'unknown' | 'out' | 'low' | 'ok'

/** Same thresholds as ERPNext's POS item selector: red at 0 or less, orange up to 10, green above. */
export function stockLevel(item: CachedItem): StockLevel {
  if (!item.stock_known) return 'unknown'
  const qty = Number(item.available_qty ?? 0)
  return qty <= 0 ? 'out' : qty <= 10 ? 'low' : 'ok'
}
