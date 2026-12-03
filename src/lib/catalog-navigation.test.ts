import { describe, expect, it } from 'vitest'
import { catalogTabHref } from './catalog-navigation'

describe('catalog tab search navigation', () => {
  it('opens a product search in the catalog', () => {
    expect(catalogTabHref('/pos', '', '/items')).toBe('/items')
    expect(catalogTabHref('/items', '?search=VAR-ITEM-01', '/prices')).toBe('/prices?search=VAR-ITEM-01')
  })

  it('keeps the search when switching across catalog tabs', () => {
    expect(catalogTabHref('/items', '?search=VAR-ITEM-01', '/variants')).toBe('/variants?search=VAR-ITEM-01')
    expect(catalogTabHref('/prices', '?search=VAR-ITEM-01', '/pendientes')).toBe('/pendientes?q=VAR-ITEM-01')
    expect(catalogTabHref('/pendientes', '?q=VAR-ITEM-01&tab=outdated', '/items')).toBe('/items?search=VAR-ITEM-01')
  })

  it('encodes the term and does not add search outside catalog navigation', () => {
    expect(catalogTabHref('/items', '?search=pollo%20y%20res', '/variants')).toBe('/variants?search=pollo%20y%20res')
    expect(catalogTabHref('/items', '?search=VAR-ITEM-01', '/stock')).toBe('/stock')
    expect(catalogTabHref('/items', '', '/variants')).toBe('/variants')
  })
})
