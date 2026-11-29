/* eslint-disable react-refresh/only-export-components */
import { useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { useVirtualizer } from '@tanstack/react-virtual'
import { getVariantAttributeCoverage, hasMultipleUoms } from '../lib/variant-cache'
import { productSearchScore } from '../lib/search'
import type { VariantItem } from '../lib/types'
import { ProductImage } from './product-image'
import type { createErpNextClient } from '../lib/erpnext'
import { ErpNextDocumentLink } from './erpnext-document-link'

const VIRTUALIZATION_THRESHOLD = 200

export function variantMatches(item: VariantItem, search: string) {
  return variantSearchScore(item, search) !== null
}

export function variantSearchScore(item: VariantItem, search: string) {
  return productSearchScore(item, search)
}

export function variantNodeIsVisible(item: VariantItem, childrenByParent: Map<string, VariantItem[]>, uomOnly: boolean, search: string): boolean {
  const children = childrenByParent.get(item.name) ?? []
  return (!uomOnly || hasMultipleUoms(item) || children.some((child) => variantNodeIsVisible(child, childrenByParent, true, search))) && (!search || variantMatches(item, search) || children.some((child) => variantNodeIsVisible(child, childrenByParent, uomOnly, search)))
}

function formatFactor(value: number) {
  return Number.isInteger(value) ? String(value) : value.toLocaleString('es-MX', { maximumFractionDigits: 4 })
}

function UomConversionSummary({ item }: { item: VariantItem }) {
  const { t } = useTranslation()
  const stockUom = item.stock_uom ?? item.uoms?.[0]?.uom ?? t('variantTree.stockFallback')
  const alternatives = (item.uoms ?? []).filter((uom) => uom.uom !== stockUom)
  if (!alternatives.length) return null
  const colors = ['border-emerald-200 bg-emerald-50 text-emerald-800', 'border-violet-200 bg-violet-50 text-violet-800', 'border-amber-200 bg-amber-50 text-amber-800', 'border-rose-200 bg-rose-50 text-rose-800']
  return <div className="variant-uom-summary"><div className="variant-uom-heading"><span className="variant-stock-badge variant-stock-conversion-badge">{t('variantTree.stockUom', { uom: stockUom })}</span></div>{alternatives.map((uom, index) => <div className={`variant-conversion ${colors[index % colors.length]}`} key={`${item.name}-${uom.uom}`}>{t('variantTree.conversion', { uom: uom.uom, factor: formatFactor(uom.conversion_factor), double: formatFactor(uom.conversion_factor * 2), stock: stockUom })}</div>)}</div>
}

function AttributeCoverageSummary({ template, variants }: { template: VariantItem; variants: VariantItem[] }) {
  const { t } = useTranslation()
  const coverage = getVariantAttributeCoverage(template, variants)
  if (!coverage.length) return <div className="variant-attribute-empty">{t('variantTree.noAttributes')}</div>
  return <div className="variant-coverage"><div className="variant-coverage-heading"><span>{t('variantTree.coverage')}</span><span>{t('variantTree.completeCount', { complete: coverage.filter((entry) => !entry.missing.length).length, total: coverage.length })}</span></div>{coverage.map((entry) => <div className="variant-coverage-row" key={`${template.name}-${entry.attribute}`}><div className="variant-coverage-title"><strong>{entry.attribute}</strong><span className={entry.missing.length ? 'variant-coverage-missing' : 'variant-coverage-complete'}>{entry.missing.length ? t('variantTree.missing', { count: entry.missing.length }) : t('variantTree.complete')}</span></div><div className="variant-value-chips">{entry.expected.length ? entry.expected.map((value) => <span className={entry.missing.includes(value) ? 'variant-value-missing' : 'variant-value-present'} key={`${entry.attribute}-${value}`}>{value}</span>) : <span className="variant-coverage-observed">{t('variantTree.detected', { count: entry.created.length })}</span>}</div></div>)}</div>
}

export function VariantTreeNode({ item, childrenByParent, depth = 0, uomOnly = false, search = '', expanded, onToggle, client, profileId, showImages = false, canCreate = true }: { item: VariantItem; childrenByParent: Map<string, VariantItem[]>; depth?: number; uomOnly?: boolean; search?: string; expanded: Set<string>; onToggle: (name: string) => void; client?: ReturnType<typeof createErpNextClient>; profileId?: string; showImages?: boolean; canCreate?: boolean }) {
  const { t } = useTranslation()
  const children = childrenByParent.get(item.name) ?? []
  const visibleChildren = children.filter((child) => variantNodeIsVisible(child, childrenByParent, uomOnly, search))
  const multipleUoms = hasMultipleUoms(item)
  if (uomOnly && !multipleUoms && !visibleChildren.length) return null
  const isTemplate = Boolean(item.has_variants) || children.length > 0
  const isExpanded = expanded.has(item.name)
  return <div className="variant-tree-node"><div className={`variant-node-row${isExpanded ? ' variant-node-row-expanded' : ''}`} style={{ paddingLeft: `${16 + depth * 28}px` }}><div className="variant-node-main">{showImages && client && profileId && <ProductImage client={client} profileId={profileId} item={item} className="variant-node-image" previewable />}<div className="variant-node-heading"><div className={`variant-node-toggle${children.length ? '' : ' variant-node-toggle-empty'}`}>{children.length > 0 && <button className="variant-expand-button" aria-label={isExpanded ? t('variantTree.hideVariants', { name: item.name }) : t('variantTree.showVariants', { name: item.name })} aria-expanded={isExpanded} onClick={() => onToggle(item.name)}>{isExpanded ? '▾' : '▸'}</button>}</div><div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><strong className="variant-node-title">{item.item_name || item.name}</strong>{isTemplate && <span className="variant-badge variant-badge-template">{t('variantTree.template')}</span>}{item.stock_uom && <span className="variant-badge variant-badge-stock">{t('variantTree.stockUom', { uom: item.stock_uom })}</span>}{children.length > 0 && <span className="variant-badge variant-badge-count">{t('variantTree.variantCount', { count: children.length })}</span>}{multipleUoms && <span className="variant-badge variant-badge-uom">{t('variantTree.uomCount', { count: item.uoms?.length ?? 0 })}</span>}{uomOnly && !multipleUoms && <span className="variant-badge variant-badge-context">{t('variantTree.context')}</span>}{item.disabled ? <span className="variant-badge variant-badge-disabled">{t('variantTree.disabled')}</span> : null}</div><div className="variant-node-meta"><span className="font-mono">{item.name}</span></div></div></div>{isTemplate && <AttributeCoverageSummary template={item} variants={children} />}{multipleUoms && <UomConversionSummary item={item} />}</div><div className="variant-node-actions">{client && <ErpNextDocumentLink client={client} doctype="Item" name={item.name} />}<Link className="button button-action button-compact" to={`/variants/${encodeURIComponent(item.name)}`}>{t('variantTree.edit')}</Link><Link className="button button-action button-compact" to={`/items/${encodeURIComponent(item.name)}/uoms`}>UOM</Link>{isTemplate && canCreate && <Link className="button button-primary button-compact" to={`/variants/new?template=${encodeURIComponent(item.name)}`}>{t('variantTree.newVariant')}</Link>}</div></div>{isExpanded && <div className="variant-children"><div className="variant-children-label">{t('variantTree.childrenLabel', { name: item.item_name || item.name })}</div>{visibleChildren.map((child) => <VariantTreeNode key={child.name} item={child} childrenByParent={childrenByParent} depth={depth + 1} uomOnly={uomOnly} search={search} expanded={expanded} onToggle={onToggle} client={client} profileId={profileId} showImages={showImages} canCreate={canCreate} />)}</div>}</div>
}

/** Roots ordered by how well they match the search; the sort is stable, so the catalog order breaks ties. */
export function orderVariantRoots(items: VariantItem[], search: string) {
  return [...items].sort((left, right) => (variantSearchScore(right, search)?.score ?? 0) - (variantSearchScore(left, search)?.score ?? 0))
}

export function VariantRoots({ items, childrenByParent, uomOnly, search, expanded, onToggle, client, profileId, showImages = false, canCreate = true }: { items: VariantItem[]; childrenByParent: Map<string, VariantItem[]>; uomOnly: boolean; search: string; expanded: Set<string>; onToggle: (name: string) => void; client?: ReturnType<typeof createErpNextClient>; profileId?: string; showImages?: boolean; canCreate?: boolean }) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const orderedItems = orderVariantRoots(items, search)
  const virtualized = items.length > VIRTUALIZATION_THRESHOLD
  const rowVirtualizer = useVirtualizer({ count: virtualized ? items.length : 0, getScrollElement: () => scrollRef.current, estimateSize: () => 80, overscan: 8 })
  if (!virtualized) return <>{orderedItems.map((item) => <VariantTreeNode key={item.name} item={item} childrenByParent={childrenByParent} uomOnly={uomOnly} search={search} expanded={expanded} onToggle={onToggle} client={client} profileId={profileId} showImages={showImages} canCreate={canCreate} />)}</>
  return <div ref={scrollRef} className="max-h-[70vh] overflow-auto"><div className="relative" style={{ height: rowVirtualizer.getTotalSize() }}>{rowVirtualizer.getVirtualItems().map((virtualRow) => { const item = orderedItems[virtualRow.index]; return <div key={item.name} ref={rowVirtualizer.measureElement} data-index={virtualRow.index} className="absolute left-0 w-full" style={{ transform: `translateY(${virtualRow.start}px)` }}><VariantTreeNode item={item} childrenByParent={childrenByParent} uomOnly={uomOnly} search={search} expanded={expanded} onToggle={onToggle} client={client} profileId={profileId} showImages={showImages} canCreate={canCreate} /></div> })}</div></div>
}
