import { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'
import packageJson from '../../package.json'
import type { CatalogPdfField, CatalogPdfFieldDefinition, CatalogPdfKind, CatalogPdfRow } from './catalog-pdf-data'
import { catalogPdfFieldValue } from './catalog-pdf-data'
import type { ItemPrice } from './types'

export type CatalogPdfImage = { itemName: string; blob: Blob }

export async function generateCatalogPdf(options: {
  kind: CatalogPdfKind
  title: string
  updatedAt?: string
  locale: string
  fields: CatalogPdfFieldDefinition[]
  includeImages: boolean
  rows: CatalogPdfRow[]
  images: CatalogPdfImage[]
  footer?: { company?: string; email?: string }
  labels: { image: string; buy: string; sell: string; disabled: string; active: string; unknownItem: string; generated: string; page: string }
}) {
  const imageNames = new Set(options.rows.map((row) => row.imageKey).filter(Boolean))
  const images = new Map(options.images.filter((image) => imageNames.has(image.itemName)).map((image) => [image.itemName, image.blob]))
  const selectedFields: Array<CatalogPdfFieldDefinition['id'] | 'image'> = [...(options.includeImages ? ['image' as const] : []), ...options.fields.map((field) => field.id)]
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4', compress: true })
  doc.setProperties({ title: options.title, subject: 'Catálogo exportado desde Mauricio ERPNext', creator: 'Mauricio ERPNext' })
  const ink = [28, 39, 56] as [number, number, number]
  const muted = [100, 116, 139] as [number, number, number]
  const themePrimary = cssRgb('--color-primary') ?? [37, 99, 235]
  const primary = ensureWhiteContrast(cssRgb('--color-primary-hover') ?? themePrimary)
  const secondary = cssRgb('--color-secondary') ?? themePrimary
  const primarySoft = mixColor(themePrimary, [255, 255, 255], 0.1)
  const secondarySoft = mixColor(secondary, [255, 255, 255], 0.12)
  const secondaryBorder = mixColor(secondary, [203, 213, 225], 0.42)
  const tableLine = mixColor([226, 232, 240], secondary, 0.18)
  const headers = selectedFields.map((field) => field === 'image' ? options.labels.image : options.fields.find((candidate) => candidate.id === field)?.label ?? field)
  const body = options.rows.map((row) => selectedFields.map((field) => field === 'image' ? '' : catalogPdfFieldValue(field, row, (price) => formatRate(price, options.locale), options.labels)))
  const availableWidth = doc.internal.pageSize.getWidth() - 24
  const columnWidths = selectedFields.map((field) => pdfColumnWidth(field, options.kind))
  const columnScale = Math.min(1, availableWidth / columnWidths.reduce((sum, width) => sum + width, 0))
  const imageData = new Map<string, string>()
  if (options.includeImages) {
    for (const itemName of imageNames) {
      const blob = images.get(itemName)
      if (blob) {
        try { imageData.set(itemName, await compressImage(blob)) } catch { images.delete(itemName) }
      }
    }
  }
  const firstPage = () => {
    doc.setFont('helvetica', 'bold')
    doc.setTextColor(...primary)
    doc.setFontSize(15)
    doc.text(options.title, 12, 14)
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(8)
    doc.setTextColor(...muted)
    const updated = options.updatedAt ? new Date(options.updatedAt).toLocaleString(options.locale) : '—'
    doc.text(`${options.labels.generated}: ${new Date().toLocaleString(options.locale)} · ${updated}`, 12, 20)
  }
  firstPage()

  autoTable(doc, {
    head: [headers],
    body,
    startY: 25,
    margin: { left: 12, right: 12, top: 25, bottom: 14 },
    theme: 'grid',
    styles: { font: 'helvetica', fontSize: columnScale < 0.72 ? 6.5 : 8, cellPadding: 3, textColor: ink, lineColor: tableLine, lineWidth: 0.15, overflow: 'linebreak', valign: 'middle' },
    headStyles: { fillColor: primary, textColor: [255, 255, 255], fontStyle: 'bold', fontSize: columnScale < 0.72 ? 6.5 : 8, cellPadding: 3 },
    alternateRowStyles: { fillColor: mixColor([248, 250, 252], primarySoft, 0.35) },
    columnStyles: Object.fromEntries(selectedFields.map((field, index) => [index, {
      cellWidth: columnWidths[index] * columnScale,
      ...(field === 'image' ? { minCellHeight: 14 } : {}),
      ...(field === 'rate' ? { halign: 'right' as const } : {}),
    }])),
    didParseCell: (data) => {
      if (data.section !== 'body') return
      const row = options.rows[data.row.index]
      if (!row) return
      if (row.kind === 'item' && (row.depth === 0 || row.item.has_variants)) data.cell.styles.fillColor = primarySoft
      if (selectedFields[data.column.index] === 'image') data.cell.styles.minCellHeight = 14
      if (selectedFields[data.column.index] === 'itemName') {
        data.cell.styles.cellPadding = { top: 2, right: 2, bottom: 2, left: 2 + Math.min(row.depth, 6) * 3 }
        if (row.kind === 'item' && (row.depth === 0 || row.item.has_variants)) data.cell.styles.fontStyle = 'bold'
      }
      if (row.kind === 'unlinked-price') data.cell.styles.textColor = muted
    },
    willDrawCell: (data) => {
      if (data.section === 'body' && selectedFields[data.column.index] === 'tags') data.cell.text = []
    },
    didDrawCell: (data) => {
      if (data.section !== 'body') return
      const row = options.rows[data.row.index]
      if (!row) return
      const field = selectedFields[data.column.index]
      if (field === 'image') {
        const image = row.imageKey ? imageData.get(row.imageKey) : undefined
        if (image) doc.addImage(image, 'JPEG', data.cell.x + 1.5, data.cell.y + 1.5, 8, 8, undefined, 'FAST')
      } else if (field === 'tags') {
        drawTagBadges(doc, data.cell, row.item.tags ?? [], secondarySoft, secondaryBorder, ink)
      }
    },
    didDrawPage: () => {
      if (doc.getNumberOfPages() > 1) firstPage()
      const pageNumber = doc.getNumberOfPages()
      const pageText = `${options.labels.page} ${pageNumber}`
      doc.setFont('helvetica', 'normal')
      doc.setFontSize(7)
      doc.setTextColor(...muted)
      const pageWidth = doc.internal.pageSize.getWidth()
      const footerY = doc.internal.pageSize.getHeight() - 6
      const leftFooter = [options.footer?.company, 'Mauricio', `v${packageJson.version}`].filter(Boolean).join(' · ')
      doc.text(fitFooterText(doc, leftFooter, 78), 12, footerY)
      if (options.footer?.email) doc.text(fitFooterText(doc, options.footer.email, 104), pageWidth / 2, footerY, { align: 'center' })
      doc.text(pageText, pageWidth - 12, footerY, { align: 'right' })
    },
  })

  const date = new Date().toISOString().slice(0, 10)
  const filename = `${options.kind}-${date}.pdf`
  const blob = doc.output('blob')
  return { filename, blob, missingImages: options.includeImages ? imageNames.size - imageData.size : 0 }
}

function fitFooterText(doc: jsPDF, value: string, maxWidth: number) {
  if (doc.getTextWidth(value) <= maxWidth) return value
  let shortened = value
  while (shortened.length > 1 && doc.getTextWidth(`${shortened}…`) > maxWidth) shortened = shortened.slice(0, -1)
  return `${shortened}...`
}

function pdfColumnWidth(field: CatalogPdfField | 'image', kind: CatalogPdfKind) {
  const widths: Record<CatalogPdfField | 'image', number> = {
    image: 14,
    itemName: kind === 'prices' ? 145 : kind === 'variants' ? 120 : 128,
    itemCode: 64,
    itemGroup: 34,
    brand: 28,
    template: 48,
    attributes: 48,
    uom: 19,
    barcodes: 38,
    tags: 54,
    priceList: 38,
    priceType: 25,
    rate: 25,
    currency: 19,
    supplier: 34,
    customer: 34,
    validity: 32,
    status: 23,
  }
  return widths[field]
}

function drawTagBadges(doc: jsPDF, cell: { x: number; y: number; width: number }, tags: string[], fill: [number, number, number], border: [number, number, number], ink: [number, number, number]) {
  const usableWidth = Math.max(4, cell.width - 6)
  const left = cell.x + 3
  const right = left + usableWidth
  let x = left
  let y = cell.y + 2
  let rowHeight = 0
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(7)
  for (const tag of tags.filter(Boolean)) {
    const lines = doc.splitTextToSize(tag, Math.max(1, usableWidth - 4))
    const width = Math.min(usableWidth, doc.getTextWidth(tag) + 4)
    const height = Math.max(5, lines.length * 3.1 + 1.6)
    if (x > left && x + width > right) {
      x = left
      y += rowHeight + 1.5
      rowHeight = 0
    }
    doc.setFillColor(...fill)
    doc.setDrawColor(...border)
    doc.setLineWidth(0.15)
    doc.roundedRect(x, y, width, height, 1.8, 1.8, 'FD')
    doc.setTextColor(...ink)
    doc.text(lines, x + 2, y + 3.2, { lineHeightFactor: 1.1 })
    x += width + 2
    rowHeight = Math.max(rowHeight, height)
  }
}

function formatRate(price: ItemPrice, locale: string) {
  const value = Number(price.price_list_rate)
  if (!Number.isFinite(value)) return ''
  return new Intl.NumberFormat(locale, { maximumFractionDigits: 4 }).format(value)
}

function cssRgb(variable: string): [number, number, number] | null {
  const value = getComputedStyle(document.documentElement).getPropertyValue(variable).trim()
  const match = value.match(/^#([\da-f]{3}|[\da-f]{6})$/i)
  if (match) {
    const hex = match[1].length === 3 ? match[1].split('').map((part) => part + part).join('') : match[1]
    return [0, 2, 4].map((index) => Number.parseInt(hex.slice(index, index + 2), 16)) as [number, number, number]
  }
  const rgb = value.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i)
  return rgb ? [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])] : null
}

function mixColor(foreground: [number, number, number], background: [number, number, number], amount: number): [number, number, number] {
  return foreground.map((channel, index) => Math.round(channel * amount + background[index] * (1 - amount))) as [number, number, number]
}

function ensureWhiteContrast(color: [number, number, number]): [number, number, number] {
  let candidate = color
  while (contrastRatio(candidate, [255, 255, 255]) < 4.5) candidate = candidate.map((channel) => Math.round(channel * 0.88)) as [number, number, number]
  return candidate
}

function contrastRatio(first: [number, number, number], second: [number, number, number]) {
  const luminance = (color: [number, number, number]) => {
    const linear = color.map((channel) => channel / 255).map((channel) => channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2)
    return linear[0] * 0.2126 + linear[1] * 0.7152 + linear[2] * 0.0722
  }
  const values = [luminance(first), luminance(second)].sort((a, b) => b - a)
  return (values[0] + 0.05) / (values[1] + 0.05)
}

async function compressImage(blob: Blob) {
  const canvas = document.createElement('canvas')
  canvas.width = 72
  canvas.height = 72
  const context = canvas.getContext('2d')
  if (!context) throw new Error('No se pudo preparar la miniatura.')
  context.fillStyle = '#ffffff'
  context.fillRect(0, 0, canvas.width, canvas.height)
  if ('createImageBitmap' in window) {
    const bitmap = await createImageBitmap(blob)
    const scale = Math.min(canvas.width / bitmap.width, canvas.height / bitmap.height)
    const width = bitmap.width * scale
    const height = bitmap.height * scale
    context.drawImage(bitmap, (canvas.width - width) / 2, (canvas.height - height) / 2, width, height)
    bitmap.close()
  } else {
    const url = URL.createObjectURL(blob)
    try {
      const image = new Image()
      await new Promise<void>((resolve, reject) => { image.onload = () => resolve(); image.onerror = () => reject(new Error('No se pudo leer una imagen del catálogo.')); image.src = url })
      const scale = Math.min(canvas.width / image.naturalWidth, canvas.height / image.naturalHeight)
      const width = image.naturalWidth * scale
      const height = image.naturalHeight * scale
      context.drawImage(image, (canvas.width - width) / 2, (canvas.height - height) / 2, width, height)
    } finally { URL.revokeObjectURL(url) }
  }
  return canvas.toDataURL('image/jpeg', 0.65)
}
