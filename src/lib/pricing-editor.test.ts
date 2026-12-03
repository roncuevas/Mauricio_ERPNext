import { describe, expect, it } from 'vitest'
import { averageComparableOppositeTypePrice, findDuplicateItemPrice, suggestComparableItemPrice, suggestConvertedItemPrice } from './pricing'

describe('price editor suggestions and duplicate detection', () => {
  const candidate = { name: 'CANDIDATE', item_code: 'ITEM-1', price_list: 'Nueva Venta', price_list_rate: 0, selling: 1, buying: 0, uom: 'Kg', currency: 'MXN' }

  it('finds the same item, list, UOM, validity and party regardless of entered rate', () => {
    const existing = { ...candidate, name: 'PRICE-1', price_list_rate: 42 }
    expect(findDuplicateItemPrice([existing], candidate)).toEqual(existing)
    expect(findDuplicateItemPrice([existing], candidate, 'PRICE-1')).toBeNull()
  })

  it('keeps ERPNext batch and packing-unit variants separate', () => {
    const existing = { ...candidate, name: 'PRICE-1', batch_no: 'BATCH-1', packing_unit: 6 }
    expect(findDuplicateItemPrice([existing], candidate)).toBeNull()
    expect(findDuplicateItemPrice([{ ...existing, batch_no: undefined, packing_unit: 0 }], candidate)?.name).toBe('PRICE-1')
  })

  it('treats an unspecified UOM as the stock UOM when checking visible duplicates', () => {
    const existing = { ...candidate, name: 'PRICE-1', uom: undefined }
    expect(findDuplicateItemPrice([existing], candidate, undefined, 'Kg')).toEqual(existing)
  })

  it('blocks an active dated price when a new price has no validity dates', () => {
    const existing = { ...candidate, name: 'PRICE-1', valid_from: '2026-10-01', valid_upto: '2026-11-01' }
    expect(findDuplicateItemPrice([existing], candidate, undefined, undefined, '2026-10-30')).toEqual(existing)
    expect(findDuplicateItemPrice([existing], candidate, undefined, undefined, '2026-09-30')).toBeNull()
    expect(findDuplicateItemPrice([{ ...existing, valid_upto: '2026-10-29' }], candidate, undefined, undefined, '2026-10-30')).toBeNull()
  })

  it('averages active purchase prices for sales and active sale prices for purchases', () => {
    const prices = [
      { ...candidate, name: 'BUY-1', buying: 1, selling: 0, price_list: 'Compra A', price_list_rate: 100 },
      { ...candidate, name: 'BUY-2', buying: 1, selling: 0, price_list: 'Compra B', price_list_rate: 120, supplier: 'Proveedor A' },
      { ...candidate, name: 'SALE-1', buying: 0, selling: 1, price_list: 'Venta A', price_list_rate: 200 },
      { ...candidate, name: 'OTHER-UOM', buying: 1, selling: 0, uom: 'Caja', price_list_rate: 999 },
      { ...candidate, name: 'OTHER-CURRENCY', buying: 1, selling: 0, currency: 'USD', price_list_rate: 999 },
      { ...candidate, name: 'EXPIRED', buying: 1, selling: 0, valid_upto: '2026-10-29', price_list_rate: 999 },
    ]
    expect(averageComparableOppositeTypePrice(prices, { ...candidate, buying: 0, selling: 1 }, 'Kg', '2026-10-30')).toMatchObject({ average: 110, count: 2 })
    expect(averageComparableOppositeTypePrice(prices, { ...candidate, buying: 1, selling: 0 }, 'Kg', '2026-10-30')).toMatchObject({ average: 200, count: 1 })
  })

  it('averages active prices from other lists only when dimensions are comparable', () => {
    const prices = [
      { ...candidate, name: 'PRICE-1', price_list: 'Lista A', price_list_rate: 80 },
      { ...candidate, name: 'PRICE-2', price_list: 'Lista B', price_list_rate: 100 },
      { ...candidate, name: 'PRICE-3', price_list: 'Otra UOM', uom: 'Unidad', price_list_rate: 999 },
      { ...candidate, name: 'PRICE-4', price_list: 'Otra moneda', currency: 'USD', price_list_rate: 999 },
      { ...candidate, name: 'PRICE-5', price_list: 'Vencida', price_list_rate: 999, valid_upto: '2025-01-01' },
    ]
    expect(suggestComparableItemPrice(prices, candidate, 'Kg', '2026-10-29')).toMatchObject({ average: 90, count: 2 })
  })

  it('converts an existing price to the requested UOM using stock-UOM conversion factors', () => {
    const itemPrices = [{ ...candidate, name: 'UNIT-PRICE', price_list: 'Standard Selling', uom: 'Unit', price_list_rate: 750 }]
    const result = suggestConvertedItemPrice(itemPrices, { ...candidate, price_list: 'Standard Selling', uom: 'Kg' }, [{ uom: 'Unit', conversion_factor: 1 }, { uom: 'Kg', conversion_factor: 0.1 }], 'Unit')
    expect(result).toMatchObject({ average: 75, count: 1, samePriceList: true })
  })

  it('prefers the selected price list and excludes expired, party-specific, batch and invalid-conversion prices', () => {
    const itemPrices = [
      { ...candidate, name: 'SAME-LIST', price_list: 'Standard Selling', uom: 'Unit', price_list_rate: 700 },
      { ...candidate, name: 'OTHER-LIST', price_list: 'Other', uom: 'Unit', price_list_rate: 900 },
      { ...candidate, name: 'EXPIRED', price_list: 'Standard Selling', uom: 'Unit', price_list_rate: 1, valid_upto: '2026-10-01' },
      { ...candidate, name: 'PARTY', price_list: 'Standard Selling', uom: 'Unit', price_list_rate: 2, customer: 'Customer A' },
      { ...candidate, name: 'BATCH', price_list: 'Standard Selling', uom: 'Unit', price_list_rate: 3, batch_no: 'BATCH-1' },
    ]
    const result = suggestConvertedItemPrice(itemPrices, { ...candidate, price_list: 'Standard Selling', uom: 'Kg' }, [{ uom: 'Kg', conversion_factor: 0.1 }], 'Unit', '2026-12-03')
    expect(result).toMatchObject({ average: 70, count: 1, samePriceList: true })
  })

  it('returns no converted suggestion when either UOM has no valid conversion factor', () => {
    const itemPrices = [{ ...candidate, name: 'UNIT-PRICE', price_list: 'Standard Selling', uom: 'Unit', price_list_rate: 750 }]
    expect(suggestConvertedItemPrice(itemPrices, { ...candidate, price_list: 'Standard Selling', uom: 'Kg' }, [], 'Unit')).toBeNull()
  })
})
