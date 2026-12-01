import { describe, expect, it } from 'vitest'
import { buildCatalogPdfRows, catalogPdfFieldValue, getCatalogPdfFields, type CatalogPdfField } from './catalog-pdf-data'
import type { ItemPrice, VariantItem } from './types'

const items: VariantItem[] = [
  { name: 'TEE', item_name: 'Playera', item_code: 'TEE', has_variants: 1, image: '/tee.jpg', stock_uom: 'Pza' },
  { name: 'TEE-RED-S', item_name: 'Playera roja chica', item_code: 'TEE-RED-S', variant_of: 'TEE', attributes: [{ attribute: 'Color', attribute_value: 'Rojo' }, { attribute: 'Talla', attribute_value: 'CH' }], stock_uom: 'Pza' },
  { name: 'TEE-OLD', item_name: 'Playera deshabilitada', item_code: 'TEE-OLD', variant_of: 'TEE', disabled: 1 },
]

const prices: ItemPrice[] = [
  { name: 'SELL-1', item_code: 'TEE-RED-S', price_list: 'Menudeo', price_list_rate: 120, selling: 1, currency: 'MXN', valid_from: '2026-01-01' },
  { name: 'BUY-1', item_code: 'TEE-RED-S', price_list: 'Compra', price_list_rate: 60, buying: 1, supplier: 'Proveedor A', currency: 'MXN' },
  { name: 'OLD-PRICE', item_code: 'TEE-OLD', price_list: 'Menudeo', price_list_rate: 20, selling: 1 },
  { name: 'ORPHAN', item_code: 'NO-ITEM', price_list: 'Menudeo', price_list_rate: 10, selling: 1 },
]

const fieldLabels = Object.fromEntries(['image', 'itemName', 'itemCode', 'itemGroup', 'brand', 'template', 'attributes', 'uom', 'barcodes', 'priceList', 'priceType', 'rate', 'currency', 'supplier', 'customer', 'validity', 'status'].map((field) => [field, field])) as Record<CatalogPdfField, string>

describe('catalog PDF export data', () => {
  it('offers compact field defaults for each catalog and keeps the product name required', () => {
    const products = getCatalogPdfFields('products', fieldLabels)
    const variants = getCatalogPdfFields('variants', fieldLabels)
    const pricesFields = getCatalogPdfFields('prices', fieldLabels)
    expect(products.filter((field) => field.defaultSelected).map((field) => field.id)).toEqual(['itemName', 'itemCode', 'itemGroup', 'brand', 'uom'])
    expect(variants.some((field) => field.id === 'attributes' && field.defaultSelected)).toBe(true)
    expect(pricesFields.filter((field) => field.defaultSelected).map((field) => field.id)).toContain('rate')
    expect(products.find((field) => field.id === 'itemName')?.label).toBe('itemName')
  })

  it('keeps template and variants together and excludes disabled items by default', () => {
    const rows = buildCatalogPdfRows('products', items, prices, false)
    expect(rows.map((row) => [row.item.name, row.depth, row.kind])).toEqual([
      ['TEE', 0, 'item'],
      ['TEE-RED-S', 1, 'item'],
    ])
    expect(buildCatalogPdfRows('variants', items, prices, true).map((row) => row.item.name)).toEqual(['TEE', 'TEE-OLD', 'TEE-RED-S'])
  })

  it('exports each cached price as a product-linked row and retains truly unlinked prices', () => {
    const rows = buildCatalogPdfRows('prices', items, prices, false)
    expect(rows.map((row) => [row.item.name, row.price?.name, row.depth, row.kind])).toEqual([
      ['TEE', undefined, 0, 'item'],
      ['TEE-RED-S', 'BUY-1', 1, 'price'],
      ['TEE-RED-S', 'SELL-1', 1, 'price'],
      ['NO-ITEM', 'ORPHAN', 0, 'unlinked-price'],
    ])
    expect(rows.some((row) => row.price?.name === 'OLD-PRICE')).toBe(false)
  })

  it('formats variants, buying and selling fields without losing product identity', () => {
    const row = buildCatalogPdfRows('prices', items, prices, false).find((candidate) => candidate.price?.name === 'BUY-1')!
    const formatRate = (price: ItemPrice) => String(price.price_list_rate)
    const labels = { buy: 'Compra', sell: 'Venta', disabled: 'Deshabilitado', active: 'Activo', unknownItem: 'Fuera de catálogo' }
    expect(catalogPdfFieldValue('itemName', row, formatRate, labels)).toBe('Playera roja chica · Compra')
    expect(catalogPdfFieldValue('attributes', row, formatRate, labels)).toBe('Color: Rojo, Talla: CH')
    expect(catalogPdfFieldValue('priceType', row, formatRate, labels)).toBe('Compra')
    expect(catalogPdfFieldValue('rate', row, formatRate, labels)).toBe('60')
    expect(catalogPdfFieldValue('supplier', row, formatRate, labels)).toBe('Proveedor A')
  })
})
