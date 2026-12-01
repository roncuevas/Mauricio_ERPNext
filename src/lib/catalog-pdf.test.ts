import { describe, expect, it } from 'vitest'
import { buildCatalogPdfRows, getCatalogPdfFields, type CatalogPdfField } from './catalog-pdf-data'
import { generateCatalogPdf } from './catalog-pdf'
import type { VariantItem } from './types'

describe('catalog PDF generation', () => {
  it('builds and downloads a landscape PDF without images by default', async () => {
    const item: VariantItem = { name: 'ITEM-1', item_code: 'SKU-1', item_name: 'Producto de prueba' }
    const rows = buildCatalogPdfRows('products', [item], [], false)
    const labels = Object.fromEntries(['image', 'itemName', 'itemCode', 'itemGroup', 'brand', 'template', 'attributes', 'uom', 'barcodes', 'priceList', 'priceType', 'rate', 'currency', 'supplier', 'customer', 'validity', 'status'].map((field) => [field, field])) as Record<CatalogPdfField, string>
    const fields = getCatalogPdfFields('products', labels).filter((field) => field.defaultSelected)
    const result = await generateCatalogPdf({
      kind: 'products', title: 'Productos', locale: 'es-MX', fields, includeImages: false, rows, images: [],
      labels: { image: 'Imagen', buy: 'Compra', sell: 'Venta', disabled: 'Deshabilitado', active: 'Activo', unknownItem: 'Fuera del catálogo', generated: 'Generado', page: 'Página' },
    })
    expect(result.filename).toMatch(/^products-\d{4}-\d{2}-\d{2}\.pdf$/)
    expect(result.missingImages).toBe(0)
    expect((await result.blob.slice(0, 5).text())).toBe('%PDF-')
  })
})
